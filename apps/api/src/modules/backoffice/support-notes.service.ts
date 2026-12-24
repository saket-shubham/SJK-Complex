import { Injectable } from '@nestjs/common';
import type { SupportNote, SupportNoteListQuery, SupportNotePage } from '@app/contracts';
import { PrismaService } from '../../platform/database/index.js';
import { AppException } from '../../platform/errors/app-exception.js';
import type { Principal } from '../../platform/http/access.js';

/** What a note is about: one customer or one order, never both. */
export type NoteSubject = { customerId: string } | { orderId: string };

interface NoteRow {
  id: string;
  body: string;
  createdAt: Date;
  authorId: string;
}

/**
 * Notes staff write about a customer or an order, for other staff.
 *
 * A note is written once and kept: there is no way to change or remove one, here or in the
 * database, so what is wrong is put right by a further note. No route a customer can call
 * reads this table, and nothing sends a note anywhere. The row is its own record of who
 * wrote it and when, so no audit entry is written beside it.
 */
@Injectable()
export class SupportNotesService {
  constructor(private readonly prisma: PrismaService) {}

  async list(subject: NoteSubject, query: SupportNoteListQuery): Promise<SupportNotePage> {
    await this.mustExist(subject);
    const [rows, total] = await Promise.all([
      this.prisma.supportNote.findMany({
        where: subject,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        select: { id: true, body: true, createdAt: true, authorId: true },
      }),
      this.prisma.supportNote.count({ where: subject }),
    ]);
    const names = await this.namesOf(rows.map((row) => row.authorId));
    return {
      items: rows.map((row) => this.toNote(row, names)),
      page: query.page,
      pageSize: query.pageSize,
      total,
    };
  }

  async add(subject: NoteSubject, body: string, principal: Principal): Promise<SupportNote> {
    await this.mustExist(subject);
    const row = await this.prisma.supportNote.create({
      data: { ...subject, authorId: principal.userId, body },
      select: { id: true, body: true, createdAt: true, authorId: true },
    });
    return this.toNote(row, await this.namesOf([row.authorId]));
  }

  private async mustExist(subject: NoteSubject): Promise<void> {
    const found =
      'customerId' in subject
        ? await this.prisma.user.findUnique({
            where: { id: subject.customerId },
            select: { id: true },
          })
        : await this.prisma.order.findUnique({
            where: { id: subject.orderId },
            select: { id: true },
          });
    if (found === null) {
      throw new AppException('NOT_FOUND', {
        detail: 'customerId' in subject ? 'There is no such account.' : 'There is no such order.',
      });
    }
  }

  private async namesOf(authorIds: readonly string[]): Promise<ReadonlyMap<string, string>> {
    const authors = await this.prisma.user.findMany({
      where: { id: { in: [...new Set(authorIds)] } },
      select: { id: true, fullName: true },
    });
    return new Map(authors.map((author) => [author.id, author.fullName]));
  }

  private toNote(row: NoteRow, names: ReadonlyMap<string, string>): SupportNote {
    return {
      id: row.id,
      body: row.body,
      createdAt: row.createdAt.toISOString(),
      author: { id: row.authorId, fullName: names.get(row.authorId) ?? 'Account no longer exists' },
    };
  }
}
