import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type {
  AttributeValues,
  ImportJob,
  ImportJobPage,
  ImportJobSummary,
  ImportListQuery,
  ImportRejectedReport,
  ImportRowsQuery,
  ImportUpload,
} from '@app/contracts';
import { PrismaService, type Prisma } from '../../platform/database/index.js';
import { AppException } from '../../platform/errors/app-exception.js';
import type { Principal } from '../../platform/http/access.js';
import { AuditService } from '../audit/index.js';
import { fieldProblem, isUniqueViolation } from './catalogue.errors.js';
import { definitionsOf } from './catalogue.rows.js';
import { toCsv } from './csv.js';
import { readImport, type ImportContext, type PlannedVariant } from './import-rows.js';
import { ProductAdminService } from './product-admin.service.js';
import { firstFreeSlug, slugify } from './slugs.js';

type JobRow = Prisma.ImportJobGetPayload<object>;
type Cells = [column: string, value: string][];

const NO_JOB = new AppException('NOT_FOUND', { detail: 'There is no such import.' });

/** The stored form of a row: column and value pairs, in the file's order. */
function cellsOf(payload: unknown): Cells {
  if (!Array.isArray(payload)) return [];
  return payload.flatMap((pair): Cells => {
    if (!Array.isArray(pair) || typeof pair[0] !== 'string' || typeof pair[1] !== 'string') {
      return [];
    }
    return [[pair[0], pair[1]]];
  });
}

function errorsOf(json: unknown): string[] {
  return Array.isArray(json) ? json.filter((item) => typeof item === 'string') : [];
}

/** The key that tells which rows are one product: the category as written and the title. */
function productKeyOf(cells: Cells): string {
  const values = new Map(cells);
  return `${(values.get('category') ?? '').toLowerCase()}|${(values.get('product_title') ?? '').toLowerCase()}`;
}

/**
 * Importing products from a spreadsheet saved as CSV.
 *
 * It happens in two steps. Uploading a file checks every row and stores the result; nothing
 * in the catalogue changes. Committing creates the products of the rows that passed, as
 * drafts, in one transaction, after checking them once more against the catalogue as it is
 * then. An import never publishes anything and never changes a product that exists.
 */
@Injectable()
export class ImportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly products: ProductAdminService,
  ) {}

  /** What the row checks need to know, read from the catalogue as it is now. */
  private async context(client: Prisma.TransactionClient): Promise<ImportContext> {
    // One after the other: inside a transaction they share one connection, which takes one
    // query at a time.
    const categories = await client.category.findMany({
      include: { attributes: true, parent: { include: { attributes: true } } },
    });
    const brands = await client.brand.findMany({ select: { id: true, slug: true } });
    const variants = await client.variant.findMany({ select: { canonicalSku: true } });
    const products = await client.product.findMany({ select: { categoryId: true, title: true } });
    return {
      categories: new Map(
        categories.map((category) => [
          category.slug,
          {
            id: category.id,
            restricted: category.isRestricted || category.parent?.isRestricted === true,
            definitions: definitionsOf(category),
          },
        ]),
      ),
      brands: new Map(brands.map((brand) => [brand.slug, { id: brand.id }])),
      skus: new Set(variants.map((variant) => variant.canonicalSku)),
      products: new Set(
        products.map((product) => `${product.categoryId}|${product.title.toLowerCase()}`),
      ),
    };
  }

  private async uploaders(rows: readonly JobRow[]): Promise<Map<string, string>> {
    const ids = [
      ...new Set(rows.flatMap((row) => (row.uploadedBy === null ? [] : [row.uploadedBy]))),
    ];
    const users = await this.prisma.user.findMany({
      where: { id: { in: ids } },
      select: { id: true, fullName: true },
    });
    return new Map(users.map((user) => [user.id, user.fullName]));
  }

  private static summary(row: JobRow, names: ReadonlyMap<string, string>): ImportJobSummary {
    return {
      id: row.id,
      fileName: row.fileName,
      status: row.status,
      rowCount: row.rowCount,
      validCount: row.validCount,
      rejectedCount: row.rejectedCount,
      createdCount: row.createdCount,
      uploadedBy: row.uploadedBy === null ? null : (names.get(row.uploadedBy) ?? null),
      createdAt: row.createdAt.toISOString(),
      committedAt: row.committedAt?.toISOString() ?? null,
    };
  }

  async list(query: ImportListQuery): Promise<ImportJobPage> {
    const [rows, total] = await Promise.all([
      this.prisma.importJob.findMany({
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      this.prisma.importJob.count(),
    ]);
    const names = await this.uploaders(rows);
    return {
      items: rows.map((row) => ImportService.summary(row, names)),
      page: query.page,
      pageSize: query.pageSize,
      total,
    };
  }

  async get(id: string, query: ImportRowsQuery): Promise<ImportJob> {
    const job = await this.prisma.importJob.findUnique({ where: { id } });
    if (job === null) throw NO_JOB;
    const where = { jobId: id, ...(query.outcome === undefined ? {} : { outcome: query.outcome }) };
    const [rows, total, ready, names] = await Promise.all([
      this.prisma.importRow.findMany({
        where,
        orderBy: { rowNo: 'asc' },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      this.prisma.importRow.count({ where }),
      this.prisma.importRow.findMany({
        where: { jobId: id, outcome: { in: ['valid', 'created'] } },
        select: { payload: true },
      }),
      this.uploaders([job]),
    ]);
    return {
      ...ImportService.summary(job, names),
      productCount: new Set(ready.map((row) => productKeyOf(cellsOf(row.payload)))).size,
      rows: {
        items: rows.map((row) => {
          const values = new Map(cellsOf(row.payload));
          return {
            rowNumber: row.rowNo,
            outcome: row.outcome,
            sku: values.get('sku') || null,
            title: values.get('product_title') || null,
            errors: errorsOf(row.errors),
          };
        }),
        page: query.page,
        pageSize: query.pageSize,
        total,
      },
    };
  }

  /** Step one: checks the file and stores the result. Nothing in the catalogue changes. */
  async preview(actor: Principal, body: ImportUpload, requestId: string): Promise<ImportJob> {
    const read = readImport(body.content, await this.context(this.prisma));
    if (!read.ok) throw fieldProblem('file', 'UNREADABLE', read.message);

    const rejected = read.rows.filter((row) => row.errors.length > 0).length;
    const id = await this.prisma.$transaction(async (transaction) => {
      const job = await transaction.importJob.create({
        data: {
          fileName: body.fileName,
          checksum: createHash('sha256').update(body.content).digest('hex'),
          uploadedBy: actor.userId,
          rowCount: read.rows.length,
          validCount: read.rows.length - rejected,
          rejectedCount: rejected,
        },
        select: { id: true },
      });
      await transaction.importRow.createMany({
        data: read.rows.map((row) => ({
          jobId: job.id,
          rowNo: row.rowNumber,
          payload: row.cells,
          errors: row.errors,
          outcome: row.errors.length > 0 ? ('rejected' as const) : ('valid' as const),
        })),
      });
      await this.audit.record(transaction, {
        actorId: actor.userId,
        action: 'catalogue.import_previewed',
        targetType: 'import',
        targetId: job.id,
        requestId,
        data: { rows: read.rows.length, valid: read.rows.length - rejected, rejected },
      });
      return job.id;
    });
    return this.get(id, { page: 1, pageSize: 50 });
  }

  /**
   * Step two: creates the products of the rows that passed, as drafts. The rows are checked
   * again first, against the catalogue as it is now; if any of them no longer passes,
   * nothing is created and the file has to be uploaded again.
   */
  async commit(actor: Principal, id: string, requestId: string): Promise<ImportJob> {
    const sellerId = await this.products.sellerId();
    try {
      await this.prisma.$transaction(
        async (transaction) => {
          const job = await transaction.importJob.findUnique({ where: { id } });
          if (job === null) throw NO_JOB;
          if (job.status !== 'previewed') {
            throw new AppException('CONFLICT', { detail: 'This file has already been imported.' });
          }
          const stored = await transaction.importRow.findMany({
            where: { jobId: id, outcome: 'valid' },
            orderBy: { rowNo: 'asc' },
          });
          if (stored.length === 0) {
            throw new AppException('CONFLICT', {
              detail: 'No row of this file passed the checks, so there is nothing to import.',
            });
          }

          // The stored rows, written out again as a file and read with today's catalogue.
          const columns = cellsOf(stored[0]?.payload).map(([column]) => column);
          const text = toCsvPlain([
            columns,
            ...stored.map((row) => cellsOf(row.payload).map(([, value]) => value)),
          ]);
          const read = readImport(text, await this.context(transaction));
          const stale = read.ok ? read.rows.filter((row) => row.planned === undefined).length : -1;
          if (!read.ok || stale !== 0) {
            throw new AppException('CONFLICT', {
              detail:
                'The catalogue has changed since this file was checked, and some of its rows no longer pass. Nothing was imported. Upload the file again to see what changed.',
            });
          }

          const groups = new Map<string, PlannedVariant[]>();
          for (const row of read.rows) {
            const planned = row.planned as PlannedVariant;
            groups.set(planned.productKey, [...(groups.get(planned.productKey) ?? []), planned]);
          }
          const taken = new Set(
            (await transaction.product.findMany({ select: { slug: true } })).map((p) => p.slug),
          );
          for (const variants of groups.values()) {
            const [first] = variants;
            if (first === undefined) continue;
            const slug = firstFreeSlug(slugify(first.title) || 'product', taken);
            taken.add(slug);
            // A value that every row of the product has is the product's own; the rest
            // are what tells its variants apart.
            const shared = Object.fromEntries(
              Object.entries(first.attributes).filter(([code, value]) =>
                variants.every((variant) => variant.attributes[code] === value),
              ),
            );
            const own = (variant: PlannedVariant): AttributeValues =>
              Object.fromEntries(
                Object.entries(variant.attributes).filter(([code]) => !(code in shared)),
              );
            const product = await transaction.product.create({
              data: {
                slug,
                title: first.title,
                description: first.description,
                categoryId: first.categoryId,
                brandId: first.brandId,
                attributes: shared,
                isDemo: first.demo,
                createdBy: actor.userId,
                variants: {
                  create: variants.map((variant, index) => ({
                    canonicalSku: variant.sku,
                    name: variant.name,
                    attributes: own(variant),
                    packUnit: variant.packUnit,
                    packQuantity: variant.packQuantity,
                    sortOrder: index,
                    offers: {
                      create: {
                        sellerId,
                        sellerSku: variant.sku,
                        unitPriceMinor: BigInt(variant.priceMinor),
                        minQty: variant.minQuantity,
                        qtyStep: variant.quantityStep,
                        saleMode: variant.saleMode,
                      },
                    },
                  })),
                },
              },
              select: { id: true },
            });
            await this.audit.record(transaction, {
              actorId: actor.userId,
              action: 'catalogue.product_created',
              targetType: 'product',
              targetId: product.id,
              requestId,
              data: { slug, importId: id, variants: variants.length },
            });
          }

          await transaction.importRow.updateMany({
            where: { jobId: id, outcome: 'valid' },
            data: { outcome: 'created' },
          });
          await transaction.importJob.update({
            where: { id },
            data: {
              status: 'committed',
              createdCount: groups.size,
              committedBy: actor.userId,
              committedAt: new Date(),
            },
          });
          await this.audit.record(transaction, {
            actorId: actor.userId,
            action: 'catalogue.import_committed',
            targetType: 'import',
            targetId: id,
            requestId,
            data: { products: groups.size, variants: stored.length, rejected: job.rejectedCount },
          });
        },
        { timeout: 30_000 },
      );
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new AppException('CONFLICT', {
          detail:
            'A product or code from this file was added to the catalogue at the same moment. Nothing was imported. Upload the file again.',
        });
      }
      throw error;
    }
    return this.get(id, { page: 1, pageSize: 50 });
  }

  /** The rejected rows as a file: the original columns, and why each row was rejected. */
  async rejectedReport(id: string): Promise<ImportRejectedReport> {
    const job = await this.prisma.importJob.findUnique({ where: { id } });
    if (job === null) throw NO_JOB;
    const rows = await this.prisma.importRow.findMany({
      where: { jobId: id, outcome: 'rejected' },
      orderBy: { rowNo: 'asc' },
    });
    const columns = cellsOf(rows[0]?.payload).map(([column]) => column);
    return {
      fileName: `${job.fileName.replace(/\.csv$/i, '')}-rejected.csv`,
      rowCount: rows.length,
      content: toCsv([
        [...columns, 'row', 'errors'],
        ...rows.map((row) => [
          ...cellsOf(row.payload).map(([, value]) => value),
          String(row.rowNo),
          errorsOf(row.errors).join(' '),
        ]),
      ]),
    };
  }
}

/** CSV for reading back here: quoted where needed, with nothing added to any value. */
function toCsvPlain(rows: readonly (readonly string[])[]): string {
  return rows
    .map(
      (row) =>
        `${row
          .map((value) => (/[",\r\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value))
          .join(',')}\n`,
    )
    .join('');
}
