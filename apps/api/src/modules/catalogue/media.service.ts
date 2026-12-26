import { createHash, randomUUID } from 'node:crypto';
import type { Readable } from 'node:stream';
import { Inject, Injectable } from '@nestjs/common';
import {
  MEDIA_MAX_BYTES,
  MEDIA_MAX_DIMENSION,
  MEDIA_MAX_PER_PRODUCT,
  STAND_IN_LICENCE,
  type AdminProduct,
  type MediaUpload,
} from '@app/contracts';
import { AppConfig } from '../../platform/config/app-config.js';
import { PrismaService, demoDataAllowed } from '../../platform/database/index.js';
import { AppException } from '../../platform/errors/app-exception.js';
import type { Principal } from '../../platform/http/access.js';
import { AuditService } from '../audit/index.js';
import { fieldProblem, isUniqueViolation } from './catalogue.errors.js';
import { PUBLIC_PRODUCT, publicMedia } from './catalogue.rows.js';
import { probeImage } from './image-probe.js';
import { MEDIA_STORAGE, type MediaStorage } from './media.storage.js';
import { ProductAdminService } from './product-admin.service.js';

export interface MediaFile {
  stream: Readable;
  size: number;
  contentType: string;
}

const NO_MEDIA = new AppException('NOT_FOUND', { detail: 'There is no such picture.' });

/** The endings a file of each kind may have in its name. */
const NAME_ENDINGS: Record<string, readonly string[]> = {
  png: ['.png'],
  jpg: ['.jpg', '.jpeg'],
  webp: ['.webp'],
};

/**
 * Pictures of products: uploading, approving, removing and serving them.
 *
 * What is believed about an uploaded file is what its own bytes say. Its name is kept as a
 * label and never used as a path; the file is stored under a name made here. A picture is
 * served to the public only when a member of staff has approved it and its product is
 * public; staff can see the rest through a route of their own. A stand-in, which the store
 * has no permission to use, is taken and served only where demo data is allowed (ADR 0028).
 */
@Injectable()
export class MediaService {
  private readonly standIns: boolean;

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly products: ProductAdminService,
    @Inject(MEDIA_STORAGE) private readonly storage: MediaStorage,
    config: AppConfig,
  ) {
    this.standIns = demoDataAllowed(config);
  }

  async upload(
    actor: Principal,
    productId: string,
    body: MediaUpload,
    requestId: string,
  ): Promise<AdminProduct> {
    if (body.licence === STAND_IN_LICENCE && !this.standIns) {
      throw fieldProblem(
        'licence',
        'NOT_ALLOWED_HERE',
        'This store takes only pictures it has the right to use',
      );
    }
    const bytes = Buffer.from(body.contentBase64, 'base64');
    if (bytes.length === 0) throw fieldProblem('file', 'EMPTY', 'The file is empty');
    if (bytes.length > MEDIA_MAX_BYTES) {
      throw fieldProblem('file', 'TOO_LARGE', 'The file is larger than 2 MB');
    }
    const image = probeImage(bytes);
    if (image === null) {
      throw fieldProblem(
        'file',
        'NOT_AN_IMAGE',
        'The file is not a PNG, JPEG or WebP picture. Other kinds, SVG included, are not accepted',
      );
    }
    if (image.width > MEDIA_MAX_DIMENSION || image.height > MEDIA_MAX_DIMENSION) {
      throw fieldProblem(
        'file',
        'TOO_LARGE',
        `The picture is ${image.width} by ${image.height} pixels. The longest side may be ${MEDIA_MAX_DIMENSION}`,
      );
    }
    const name = body.fileName.toLowerCase();
    if (!(NAME_ENDINGS[image.extension] ?? []).some((ending) => name.endsWith(ending))) {
      throw fieldProblem(
        'file',
        'NAME_MISMATCH',
        `The file's name does not match what it holds, which is a ${image.extension.toUpperCase()} picture`,
      );
    }

    const product = await this.prisma.product.findUnique({
      where: { id: productId },
      select: { _count: { select: { media: true } } },
    });
    if (product === null)
      throw new AppException('NOT_FOUND', { detail: 'There is no such product.' });
    if (product._count.media >= MEDIA_MAX_PER_PRODUCT) {
      throw new AppException('CONFLICT', {
        detail: `A product can have at most ${MEDIA_MAX_PER_PRODUCT} pictures. Remove one first.`,
      });
    }

    const checksum = createHash('sha256').update(bytes).digest('hex');
    const already = (): AppException =>
      fieldProblem('file', 'DUPLICATE', 'This picture is already attached to the product');
    if ((await this.prisma.productMedia.count({ where: { productId, checksum } })) > 0) {
      throw already();
    }

    const storageKey = `${randomUUID()}.${image.extension}`;
    await this.storage.put(storageKey, bytes);
    try {
      await this.prisma.$transaction(async (transaction) => {
        const media = await transaction.productMedia.create({
          data: {
            productId,
            storageKey,
            fileName: body.fileName,
            contentType: image.contentType,
            byteSize: bytes.length,
            width: image.width,
            height: image.height,
            checksum,
            altText: body.altText,
            source: body.source,
            licence: body.licence,
            sortOrder: product._count.media,
            uploadedBy: actor.userId,
          },
          select: { id: true },
        });
        await this.audit.record(transaction, {
          actorId: actor.userId,
          action: 'catalogue.media_uploaded',
          targetType: 'product',
          targetId: productId,
          requestId,
          data: {
            mediaId: media.id,
            contentType: image.contentType,
            byteSize: bytes.length,
            licence: body.licence,
          },
        });
      });
    } catch (error) {
      // The row was not written, so the file must not stay either.
      await this.storage.remove(storageKey);
      if (isUniqueViolation(error)) throw already();
      throw error;
    }
    return this.products.get(productId);
  }

  /**
   * Lets the public see the picture. For a stand-in this does not say that the store may use
   * it: it is shown as a sample, and only where demo data is allowed.
   */
  async approve(actor: Principal, mediaId: string, requestId: string): Promise<AdminProduct> {
    const productId = await this.prisma.$transaction(async (transaction) => {
      const media = await transaction.productMedia.findUnique({
        where: { id: mediaId },
        select: { productId: true, approvedAt: true, licence: true },
      });
      if (media === null) throw NO_MEDIA;
      if (media.approvedAt !== null) {
        throw new AppException('CONFLICT', { detail: 'This picture is already approved.' });
      }
      await transaction.productMedia.update({
        where: { id: mediaId },
        data: { approvedAt: new Date(), approvedBy: actor.userId },
      });
      await this.audit.record(transaction, {
        actorId: actor.userId,
        action: 'catalogue.media_approved',
        targetType: 'product',
        targetId: media.productId,
        requestId,
        data: { mediaId, licence: media.licence },
      });
      return media.productId;
    });
    return this.products.get(productId);
  }

  async remove(actor: Principal, mediaId: string, requestId: string): Promise<AdminProduct> {
    const removed = await this.prisma.$transaction(async (transaction) => {
      const media = await transaction.productMedia.findUnique({
        where: { id: mediaId },
        select: { productId: true, storageKey: true, approvedAt: true },
      });
      if (media === null) throw NO_MEDIA;
      await transaction.productMedia.delete({ where: { id: mediaId } });
      await this.audit.record(transaction, {
        actorId: actor.userId,
        action: 'catalogue.media_removed',
        targetType: 'product',
        targetId: media.productId,
        requestId,
        data: { mediaId, wasApproved: media.approvedAt !== null },
      });
      return media;
    });
    await this.storage.remove(removed.storageKey);
    return this.products.get(removed.productId);
  }

  /** A picture for staff, approved or not. */
  async openForStaff(mediaId: string): Promise<MediaFile> {
    const media = await this.prisma.productMedia.findUnique({
      where: { id: mediaId },
      select: { storageKey: true, contentType: true },
    });
    const file = media === null ? undefined : await this.storage.open(media.storageKey);
    if (media === null || file === undefined) throw NO_MEDIA;
    return { ...file, contentType: media.contentType };
  }

  /** A picture for anyone: only if it is approved and its product is public. */
  async openForPublic(storageKey: string): Promise<MediaFile> {
    const media = await this.prisma.productMedia.findFirst({
      where: { storageKey, ...publicMedia(this.standIns), product: PUBLIC_PRODUCT },
      select: { storageKey: true, contentType: true },
    });
    const file = media === null ? undefined : await this.storage.open(media.storageKey);
    if (media === null || file === undefined) throw NO_MEDIA;
    return { ...file, contentType: media.contentType };
  }
}
