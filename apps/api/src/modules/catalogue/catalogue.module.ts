import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/index.js';
import { AdminCollectionController } from './admin-collections.controller.js';
import { AdminImportController } from './admin-import.controller.js';
import { AdminProductController } from './admin-product.controller.js';
import { AdminBrandController, AdminCategoryController } from './admin-taxonomy.controller.js';
import { BrowseController } from './browse.controller.js';
import { BrowseService } from './browse.service.js';
import { CatalogueController } from './catalogue.controller.js';
import { CatalogueService } from './catalogue.service.js';
import { CollectionsAdminService } from './collections-admin.service.js';
import { ImportService } from './import.service.js';
import { MediaService } from './media.service.js';
import { LocalMediaStorage, MEDIA_STORAGE } from './media.storage.js';
import { ProductAdminService } from './product-admin.service.js';
import { PostgresSearchProvider, SearchProvider } from './search.provider.js';
import { TaxonomyService } from './taxonomy.service.js';

/**
 * The catalogue: what the store shows, and the staff routes that maintain it.
 *
 * Pictures are kept through `MediaStorage`. The files are on this machine's disk for now;
 * a hosted store replaces `LocalMediaStorage` here and nowhere else. Search goes through
 * `SearchProvider` in the same way: PostgreSQL answers it, and another engine would
 * replace `PostgresSearchProvider` here.
 */
@Module({
  imports: [AuditModule],
  controllers: [
    CatalogueController,
    AdminCategoryController,
    AdminBrandController,
    AdminProductController,
    AdminImportController,
    BrowseController,
    AdminCollectionController,
  ],
  providers: [
    CatalogueService,
    TaxonomyService,
    ProductAdminService,
    MediaService,
    ImportService,
    BrowseService,
    CollectionsAdminService,
    { provide: MEDIA_STORAGE, useClass: LocalMediaStorage },
    { provide: SearchProvider, useClass: PostgresSearchProvider },
  ],
  // Read by the saved module (Phase 11), which shows saved products as the catalogue's cards.
  exports: [CatalogueService],
})
export class CatalogueModule {}
