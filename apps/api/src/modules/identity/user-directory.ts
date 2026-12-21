import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../platform/database/index.js';

/** What another module may know about an account. */
export interface DirectoryEntry {
  id: string;
  email: string;
  fullName: string;
  emailVerified: boolean;
  active: boolean;
}

/**
 * Lets other modules find an account without reading the users table themselves. It gives
 * out names and addresses, so a caller must already be entitled to see them.
 */
@Injectable()
export class UserDirectory {
  constructor(private readonly prisma: PrismaService) {}

  private static readonly SELECT = {
    id: true,
    email: true,
    fullName: true,
    emailVerifiedAt: true,
    status: true,
  } as const;

  private static toEntry(row: {
    id: string;
    email: string;
    fullName: string;
    emailVerifiedAt: Date | null;
    status: string;
  }): DirectoryEntry {
    return {
      id: row.id,
      email: row.email,
      fullName: row.fullName,
      emailVerified: row.emailVerifiedAt !== null,
      active: row.status === 'active',
    };
  }

  async findByEmail(email: string): Promise<DirectoryEntry | undefined> {
    const row = await this.prisma.user.findUnique({
      where: { email },
      select: UserDirectory.SELECT,
    });
    return row === null ? undefined : UserDirectory.toEntry(row);
  }

  async findByIds(ids: readonly string[]): Promise<Map<string, DirectoryEntry>> {
    if (ids.length === 0) return new Map();
    const rows = await this.prisma.user.findMany({
      where: { id: { in: [...ids] } },
      select: UserDirectory.SELECT,
    });
    return new Map(rows.map((row) => [row.id, UserDirectory.toEntry(row)]));
  }
}
