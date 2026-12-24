import { Injectable, Logger } from '@nestjs/common';
import {
  MAX_QUOTE_QUANTITY,
  type AdminQuote,
  type AdminQuoteListQuery,
  type AdminQuotePage,
  type AdminQuoteRevision,
  type QuoteClose,
  type QuoteDraft,
  type QuotePublish,
  type QuoteReviewHandled,
  type QuoteStatus,
} from '@app/contracts';
import { AppConfig } from '../../platform/config/app-config.js';
import { PrismaService, Prisma } from '../../platform/database/index.js';
import { AppException } from '../../platform/errors/app-exception.js';
import { AuditService } from '../audit/index.js';
import { UserDirectory } from '../identity/index.js';
import { OutboxService } from '../outbox/index.js';
import { QUOTE_EVENTS } from './quote.events.js';
import {
  endOfIndiaDay,
  indiaDateOf,
  revisionHashOf,
  totalsOf,
  validityWindow,
} from './quote.pricing.js';
import {
  actorOf,
  adminLineNowOf,
  deliveryOfRow,
  inr,
  isDemoQuote,
  isDemoRevision,
  revisionFactsOf,
  toAccepted,
  toItem,
  toRevisionLine,
  totalsOfRow,
  type OffersNow,
  type RevisionRow,
} from './quote.rows.js';
import { QuoteStore } from './quote.store.js';
import { QUOTE_TERMS, storedSentences, termsOf } from './quote.terms.js';

type Db = Prisma.TransactionClient;

/** The member of staff who takes a step, and the request it came in. */
export interface QuoteStaffActor {
  actorId: string;
  requestId: string | null;
}

const NO_SUCH_QUOTE = 'There is no such quotation.';

/** The states in which staff may still write to a quotation. */
const OPEN: readonly QuoteStatus[] = ['submitted', 'quoted', 'changes_requested'];

interface FieldProblem {
  path: string;
  code: string;
  message: string;
}

/**
 * Quotations, as staff write them
 * (docs/adr/0022-business-purchasing-and-quotations-as-built.md).
 *
 * A revision is a draft until it is published. Staff type the price of one pack and the
 * delivery charge; every line total and total is worked out here. Publishing fixes the
 * revision for good: its hash is worked out from its stored lines, the revision before it
 * is marked as replaced, the quotation becomes "quoted", and the history row, the audit
 * entry and the message to the buyer are written in the same transaction. A correction is
 * a new revision.
 *
 * Every change locks the quotation's row first, so two members of staff, or staff and the
 * buyer, act on a quotation one after the other.
 */
@Injectable()
export class QuotesAdminService {
  private readonly logger = new Logger(QuotesAdminService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfig,
    private readonly store: QuoteStore,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
    private readonly directory: UserDirectory,
  ) {}

  // --- Reading -----------------------------------------------------------------------------

  async list(query: AdminQuoteListQuery): Promise<AdminQuotePage> {
    // The queue never shows a quotation as ready whose date has passed.
    await this.store.expireDue();
    const toFollowUp = {
      status: 'accepted',
      outcome: 'assisted_review',
      reviewHandledAt: null,
    } satisfies Prisma.QuoteWhereInput;
    const filter: Prisma.QuoteWhereInput =
      query.accepted === 'to_follow_up'
        ? toFollowUp
        : query.accepted === 'with_order'
          ? { status: 'accepted', outcome: 'order' }
          : query.status === undefined
            ? {}
            : { status: query.status };
    const where: Prisma.QuoteWhereInput = {
      ...filter,
      ...(query.q === undefined ? {} : { quoteNumber: { contains: query.q.toUpperCase() } }),
    };
    // Where staff have something to do, the one that has waited longest comes first.
    const waiting =
      query.accepted === 'to_follow_up' ||
      (query.accepted === undefined &&
        (query.status === 'submitted' || query.status === 'changes_requested'));
    const direction = waiting ? 'asc' : 'desc';
    const [rows, total, submitted, changesRequested, followUps] = await Promise.all([
      this.prisma.quote.findMany({
        where,
        orderBy: [{ createdAt: direction }, { id: direction }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        include: {
          requester: { select: { fullName: true } },
          business: { select: { legalName: true } },
          items: { select: { isDemo: true } },
          revisions: {
            where: { state: { in: ['draft', 'published'] } },
            select: {
              revisionNo: true,
              state: true,
              totalMinor: true,
              validUntil: true,
              deliveryIsDemo: true,
              items: { select: { isDemo: true } },
            },
          },
        },
      }),
      this.prisma.quote.count({ where }),
      this.prisma.quote.count({ where: { status: 'submitted' } }),
      this.prisma.quote.count({ where: { status: 'changes_requested' } }),
      this.prisma.quote.count({ where: toFollowUp }),
    ]);
    return {
      items: rows.map((row) => {
        const current = row.revisions.find(
          (one) => one.state === 'published' && one.revisionNo === row.currentRevisionNo,
        );
        return {
          id: row.id,
          quoteNumber: row.quoteNumber,
          status: row.status,
          createdAt: row.createdAt.toISOString(),
          updatedAt: row.updatedAt.toISOString(),
          requesterName: row.requester.fullName,
          businessName: row.business?.legalName ?? null,
          deliveryPincode: row.deliveryPincode,
          lineCount: row.items.length,
          revisionNo: current?.revisionNo ?? null,
          total: current === undefined ? null : inr(current.totalMinor),
          validUntil: current?.validUntil?.toISOString() ?? null,
          hasDraft: row.revisions.some((one) => one.state === 'draft'),
          outcome: row.status === 'accepted' ? row.outcome : null,
          toFollowUp:
            row.status === 'accepted' &&
            row.outcome === 'assisted_review' &&
            row.reviewHandledAt === null,
          demo:
            row.items.some((item) => item.isDemo) ||
            (current !== undefined &&
              (current.deliveryIsDemo || current.items.some((item) => item.isDemo))),
        };
      }),
      page: query.page,
      pageSize: query.pageSize,
      total,
      counts: { submitted, changesRequested, toFollowUp: followUps },
    };
  }

  async get(quoteId: string): Promise<AdminQuote> {
    const now = new Date();
    await this.store.expireIfDue(quoteId, now);
    const row = await this.store.load(this.prisma, { id: quoteId });
    if (row === null) throw new AppException('NOT_FOUND', { detail: NO_SUCH_QUOTE });

    const offers = await this.store.offersNow(this.prisma, this.store.offerIdsOf(row));
    const assessment = await this.store.assess(this.prisma, row, offers);
    const area = await this.store.area(this.prisma, row.deliveryPincode);
    const methods = await this.prisma.deliveryMethod.findMany({
      where: { status: 'active' },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      select: { code: true, name: true, isDemo: true },
    });
    const staffIds = new Set<string>();
    for (const revision of row.revisions) {
      staffIds.add(revision.preparedBy);
      if (revision.publishedBy !== null) staffIds.add(revision.publishedBy);
    }
    for (const event of row.events) {
      if (event.actorId !== null && event.actorId !== row.requesterId) staffIds.add(event.actorId);
    }
    if (row.reviewHandledBy !== null) staffIds.add(row.reviewHandledBy);
    const staff = await this.directory.findByIds([...staffIds]);
    const nameOf = (id: string | null): string | null =>
      id === null ? null : (staff.get(id)?.fullName ?? null);

    const window = validityWindow(now, this.config.quotes.maxValidityDays);
    const open = OPEN.includes(row.status);
    const accepted = toAccepted(row);
    return {
      id: row.id,
      quoteNumber: row.quoteNumber,
      status: row.status,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      deliveryPincode: row.deliveryPincode,
      note: row.note,
      requester: row.requester,
      business:
        row.business === null
          ? null
          : {
              id: row.business.id,
              name: row.business.legalName,
              status: row.business.status,
              requesterMayAct: await this.store.companyAccess(this.prisma, row),
            },
      deliveryArea: {
        serviceable: area?.isActive === true,
        city: area?.city ?? null,
        state: area?.state ?? null,
        demo: area?.isDemo ?? false,
      },
      items: row.items.map((item) => ({
        ...toItem(item, offers),
        now: adminLineNowOf(item.offerId, item.quantity, offers),
      })),
      revisions: row.revisions.map((revision) => toAdminRevision(revision, offers, now, nameOf)),
      history: row.events.map((event) => ({
        kind: event.kind,
        at: event.createdAt.toISOString(),
        by: actorOf(event.actorId, row.requesterId),
        actorName: event.actorId === row.requesterId ? null : nameOf(event.actorId),
        revisionNo: event.revisionNo,
        note: event.note,
      })),
      accepted:
        accepted === null
          ? null
          : {
              ...accepted,
              reviewHandledAt: row.reviewHandledAt?.toISOString() ?? null,
              reviewHandledBy: nameOf(row.reviewHandledBy),
              reviewNote: row.reviewNote,
            },
      acceptancePreview:
        assessment === null
          ? null
          : {
              expectedOutcome: assessment.outcome,
              assistedReasons:
                assessment.outcome === 'assisted_review' ? assessment.assistedReasons : [],
              blocked:
                assessment.blocked === null
                  ? null
                  : { code: assessment.blocked.code, message: assessment.blocked.message },
            },
      needsNewRevision: assessment !== null && assessment.invalid !== null,
      deliveryMethods: methods.map((method) => ({
        code: method.code,
        name: method.name,
        demo: method.isDemo,
      })),
      rules: {
        maxLines: this.config.quotes.maxLines,
        maxQuantity: MAX_QUOTE_QUANTITY,
        maxValidityDays: this.config.quotes.maxValidityDays,
        earliestValidUntilDate: window.earliest,
        latestValidUntilDate: window.latest,
      },
      terms: termsOf(QUOTE_TERMS.version, QUOTE_TERMS.sentences),
      actions: {
        saveDraft: open,
        publish: open && row.revisions.some((one) => one.state === 'draft' && one.items.length > 0),
        close: open,
        markReviewHandled:
          row.status === 'accepted' &&
          row.outcome === 'assisted_review' &&
          row.reviewHandledAt === null,
      },
      demo: isDemoQuote(row),
    };
  }

  // --- Writing a revision ------------------------------------------------------------------

  /** Writes the draft of the next revision, in place of the draft that was there. */
  async saveDraft(actor: QuoteStaffActor, quoteId: string, body: QuoteDraft): Promise<AdminQuote> {
    const now = new Date();
    const { maxLines, maxValidityDays } = this.config.quotes;
    await this.prisma.$transaction(async (transaction) => {
      const quote = await this.locked(transaction, quoteId);
      if (!OPEN.includes(quote.status)) throw new AppException('QUOTE_NOT_OPEN');

      const problems: FieldProblem[] = [];
      const window = validityWindow(now, maxValidityDays);
      if (body.validUntil < window.earliest) {
        problems.push({
          path: 'validUntil',
          code: 'TOO_EARLY',
          message: 'Choose today or a later day.',
        });
      } else if (body.validUntil > window.latest) {
        problems.push({
          path: 'validUntil',
          code: 'TOO_LATE',
          message: `A quotation can stay open for at most ${maxValidityDays} days: choose ${window.latest} or an earlier day.`,
        });
      }
      if (body.items.length > maxLines) {
        problems.push({
          path: 'items',
          code: 'TOO_MANY',
          message: `A quotation has at most ${maxLines} lines.`,
        });
      }

      const method =
        body.delivery === null
          ? null
          : await transaction.deliveryMethod.findFirst({
              where: { code: body.delivery.methodCode, status: 'active' },
              select: { code: true, name: true, isDemo: true },
            });
      if (body.delivery !== null && method === null) {
        problems.push({
          path: 'delivery.methodCode',
          code: 'UNKNOWN',
          message: 'The store has no such delivery method that is switched on.',
        });
      }

      const sizes = await this.store.quotableSizes(
        transaction,
        body.items.flatMap((item) => (item.sku === null ? [] : [item.sku])),
      );
      const requestLines = new Set(
        (
          await transaction.quoteItem.findMany({ where: { quoteId }, select: { lineNo: true } })
        ).map((item) => item.lineNo),
      );
      const seen = new Set<string>();
      body.items.forEach((item, index) => {
        if (item.requestLineNo !== null && !requestLines.has(item.requestLineNo)) {
          problems.push({
            path: `items.${index}.requestLineNo`,
            code: 'UNKNOWN',
            message: 'The request has no such line.',
          });
        }
        if (item.sku === null) return;
        if (seen.has(item.sku)) {
          problems.push({
            path: `items.${index}.sku`,
            code: 'DUPLICATE',
            message: 'This product code is on another line already. Put the packs on one line.',
          });
        } else if (!sizes.has(item.sku)) {
          problems.push({
            path: `items.${index}.sku`,
            code: 'UNKNOWN',
            message:
              'There is no such size in the store’s public catalogue. Describe the item in words instead.',
          });
        }
        seen.add(item.sku);
      });
      if (problems.length > 0) throw new AppException('VALIDATION_FAILED', { errors: problems });

      const area = await this.store.area(transaction, quote.deliveryPincode);
      const totals = totalsOf(body.items, body.delivery?.chargeMinor ?? null);
      const figures = {
        validUntil: endOfIndiaDay(body.validUntil),
        subtotalMinor: BigInt(totals.subtotalMinor),
        deliveryMinor: totals.deliveryMinor === null ? null : BigInt(totals.deliveryMinor),
        taxMinor: BigInt(totals.taxMinor),
        totalMinor: BigInt(totals.totalMinor),
        deliveryMethodCode: method?.code ?? null,
        deliveryMethodName: method?.name ?? null,
        deliveryIsDemo: method !== null && (method.isDemo || area?.isDemo === true),
        termsVersion: QUOTE_TERMS.version,
        terms: [...QUOTE_TERMS.sentences],
        noteToBuyer: body.noteToBuyer,
        preparedBy: actor.actorId,
        preparedAt: now,
      };
      const lines = body.items.map((item, index) => {
        const size = item.sku === null ? undefined : sizes.get(item.sku);
        const common = {
          lineNo: index + 1,
          requestLineNo: item.requestLineNo,
          quantity: item.quantity,
          unitPriceMinor: BigInt(item.unitPriceMinor),
          lineTotalMinor: BigInt(totals.lineTotalsMinor[index] ?? 0),
          note: item.note,
        };
        return size === undefined
          ? { ...common, description: item.description }
          : {
              ...common,
              offerId: size.offerId,
              sellerId: size.sellerId,
              sku: size.sku,
              title: size.title,
              variantName: size.variantName,
              packUnit: size.packUnit,
              packQuantity: size.packQuantity,
              isDemo: size.isDemo,
              variantSnapshot: size.snapshot,
            };
      });

      const draft = await transaction.quoteRevision.findFirst({
        where: { quoteId, state: 'draft' },
        select: { id: true, revisionNo: true },
      });
      let revisionNo: number;
      let revisionId: string;
      if (draft === null) {
        const latest = await transaction.quoteRevision.aggregate({
          where: { quoteId },
          _max: { revisionNo: true },
        });
        revisionNo = (latest._max.revisionNo ?? 0) + 1;
        const created = await transaction.quoteRevision.create({
          data: { quoteId, revisionNo, state: 'draft', ...figures },
          select: { id: true },
        });
        revisionId = created.id;
      } else {
        revisionNo = draft.revisionNo;
        revisionId = draft.id;
        await transaction.quoteRevisionItem.deleteMany({ where: { revisionId } });
        await transaction.quoteRevision.update({ where: { id: revisionId }, data: figures });
      }
      if (lines.length > 0) {
        await transaction.quoteRevisionItem.createMany({
          data: lines.map((line) => ({ revisionId, ...line })),
        });
      }
      await this.audit.record(transaction, {
        actorId: actor.actorId,
        action: 'quote.draft_saved',
        targetType: 'quote',
        targetId: quoteId,
        requestId: actor.requestId,
        data: {
          quoteNumber: quote.quoteNumber,
          revisionNo,
          lines: lines.length,
          totalMinor: totals.totalMinor,
        },
      });
    });
    return this.get(quoteId);
  }

  /** Publishes the draft the member of staff was shown. From then on it cannot be changed. */
  async publish(actor: QuoteStaffActor, quoteId: string, body: QuotePublish): Promise<AdminQuote> {
    const now = new Date();
    const { maxValidityDays } = this.config.quotes;
    await this.prisma.$transaction(async (transaction) => {
      const quote = await this.locked(transaction, quoteId);
      if (!OPEN.includes(quote.status)) throw new AppException('QUOTE_NOT_OPEN');

      const draft = await transaction.quoteRevision.findFirst({
        where: { quoteId, revisionNo: body.revisionNo, state: 'draft' },
        include: { items: { orderBy: { lineNo: 'asc' } } },
      });
      if (draft === null || draft.updatedAt.getTime() !== new Date(body.draftUpdatedAt).getTime()) {
        throw new AppException('CONFLICT', {
          detail:
            'The draft is not the one you were shown: it was changed or published in between. Read the quotation again.',
        });
      }
      if (draft.items.length === 0) {
        throw new AppException('VALIDATION_FAILED', {
          errors: [
            {
              path: 'items',
              code: 'REQUIRED',
              message: 'A quotation is published with at least one line.',
            },
          ],
        });
      }
      const window = validityWindow(now, maxValidityDays);
      if (
        draft.validUntil === null ||
        draft.validUntil <= now ||
        indiaDateOf(draft.validUntil) > window.latest
      ) {
        throw new AppException('VALIDATION_FAILED', {
          errors: [
            {
              path: 'validUntil',
              code: 'OUT_OF_RANGE',
              message: `The date until which the quotation can be accepted must be between ${window.earliest} and ${window.latest}. Save the draft with a new date.`,
            },
          ],
        });
      }

      // The revision before this one is replaced; then this one is fixed, with the terms of
      // today and the hash of exactly what is stored.
      await transaction.quoteRevision.updateMany({
        where: { quoteId, state: 'published' },
        data: { state: 'superseded' },
      });
      const published: RevisionRow = {
        ...draft,
        termsVersion: QUOTE_TERMS.version,
        terms: [...QUOTE_TERMS.sentences],
      };
      const contentHash = revisionHashOf(revisionFactsOf(quoteId, published));
      await transaction.quoteRevision.update({
        where: { id: draft.id },
        data: {
          state: 'published',
          termsVersion: QUOTE_TERMS.version,
          terms: [...QUOTE_TERMS.sentences],
          publishedBy: actor.actorId,
          publishedAt: now,
          contentHash,
        },
      });
      await transaction.quote.update({
        where: { id: quoteId },
        data: { status: 'quoted', currentRevisionNo: draft.revisionNo },
      });
      await transaction.quoteEvent.create({
        data: {
          quoteId,
          kind: 'revision_published',
          revisionNo: draft.revisionNo,
          actorId: actor.actorId,
          createdAt: now,
        },
      });
      await this.audit.record(transaction, {
        actorId: actor.actorId,
        action: 'quote.revision_published',
        targetType: 'quote',
        targetId: quoteId,
        requestId: actor.requestId,
        data: {
          quoteNumber: quote.quoteNumber,
          revisionNo: draft.revisionNo,
          lines: draft.items.length,
          totalMinor: Number(draft.totalMinor),
          validUntil: draft.validUntil.toISOString(),
        },
      });
      await this.outbox.enqueue(transaction, {
        type: QUOTE_EVENTS.revisionPublished,
        payload: { quoteId, revisionNo: draft.revisionNo },
      });
    });
    this.logger.log({ quoteId, revisionNo: body.revisionNo }, 'Quotation revision published');
    return this.get(quoteId);
  }

  // --- Closing and following up ------------------------------------------------------------

  /** Closes a request that is still open, with a reason that is sent to the buyer. */
  async close(actor: QuoteStaffActor, quoteId: string, body: QuoteClose): Promise<AdminQuote> {
    const now = new Date();
    await this.prisma.$transaction(async (transaction) => {
      const quote = await this.locked(transaction, quoteId);
      if (!OPEN.includes(quote.status)) throw new AppException('QUOTE_NOT_OPEN');
      const { count } = await transaction.quote.updateMany({
        where: { id: quoteId, status: quote.status },
        data: { status: 'closed' },
      });
      if (count !== 1) throw new AppException('QUOTE_NOT_OPEN');
      await transaction.quoteEvent.create({
        data: {
          quoteId,
          kind: 'closed',
          revisionNo: quote.currentRevisionNo,
          actorId: actor.actorId,
          note: body.reason,
          createdAt: now,
        },
      });
      await this.audit.record(transaction, {
        actorId: actor.actorId,
        action: 'quote.closed',
        targetType: 'quote',
        targetId: quoteId,
        requestId: actor.requestId,
        data: { quoteNumber: quote.quoteNumber, from: quote.status, reason: body.reason },
      });
      await this.outbox.enqueue(transaction, {
        type: QUOTE_EVENTS.closed,
        payload: { quoteId },
      });
    });
    return this.get(quoteId);
  }

  /** Records that an acceptance without an order was followed up. Once. */
  async reviewHandled(
    actor: QuoteStaffActor,
    quoteId: string,
    body: QuoteReviewHandled,
  ): Promise<AdminQuote> {
    const now = new Date();
    await this.prisma.$transaction(async (transaction) => {
      const quote = await this.locked(transaction, quoteId);
      const { count } = await transaction.quote.updateMany({
        where: {
          id: quoteId,
          status: 'accepted',
          outcome: 'assisted_review',
          reviewHandledAt: null,
        },
        data: { reviewHandledAt: now, reviewHandledBy: actor.actorId, reviewNote: body.note },
      });
      if (count !== 1) throw new AppException('QUOTE_NOT_OPEN');
      await transaction.quoteEvent.create({
        data: {
          quoteId,
          kind: 'review_handled',
          revisionNo: quote.currentRevisionNo,
          actorId: actor.actorId,
          note: body.note,
          createdAt: now,
        },
      });
      // The note is free text that may name a person: it stays out of the audit log.
      await this.audit.record(transaction, {
        actorId: actor.actorId,
        action: 'quote.review_handled',
        targetType: 'quote',
        targetId: quoteId,
        requestId: actor.requestId,
        data: { quoteNumber: quote.quoteNumber, revisionNo: quote.currentRevisionNo },
      });
    });
    return this.get(quoteId);
  }

  // --- Inside ------------------------------------------------------------------------------

  /** The quotation, its row locked until the transaction ends. */
  private async locked(
    transaction: Db,
    quoteId: string,
  ): Promise<{
    quoteNumber: string;
    status: QuoteStatus;
    currentRevisionNo: number | null;
    deliveryPincode: string;
  }> {
    const rows = await transaction.$queryRaw<{ id: string }[]>(
      Prisma.sql`SELECT id FROM quotes WHERE id = ${quoteId}::uuid FOR UPDATE`,
    );
    const quote =
      rows.length === 0
        ? null
        : await transaction.quote.findUnique({
            where: { id: quoteId },
            select: {
              quoteNumber: true,
              status: true,
              currentRevisionNo: true,
              deliveryPincode: true,
            },
          });
    if (quote === null) throw new AppException('NOT_FOUND', { detail: NO_SUCH_QUOTE });
    return quote;
  }
}

/** A revision as staff see it, a draft as well. */
function toAdminRevision(
  row: RevisionRow,
  offers: OffersNow,
  now: Date,
  nameOf: (id: string | null) => string | null,
): AdminQuoteRevision {
  return {
    revisionNo: row.revisionNo,
    state: row.state,
    validUntil: row.validUntil?.toISOString() ?? null,
    validUntilDate: row.validUntil === null ? null : indiaDateOf(row.validUntil),
    expired: row.validUntil !== null && row.validUntil <= now,
    lines: row.items.map((item) => ({
      ...toRevisionLine(item, offers),
      now: adminLineNowOf(item.offerId, item.quantity, offers),
    })),
    totals: totalsOfRow(row),
    delivery: deliveryOfRow(row),
    terms: termsOf(row.termsVersion, storedSentences(row.terms)),
    noteToBuyer: row.noteToBuyer,
    preparedBy: nameOf(row.preparedBy),
    preparedAt: row.preparedAt.toISOString(),
    publishedBy: nameOf(row.publishedBy),
    publishedAt: row.publishedAt?.toISOString() ?? null,
    contentHash: row.contentHash,
    updatedAt: row.updatedAt.toISOString(),
    demo: isDemoRevision(row),
  };
}
