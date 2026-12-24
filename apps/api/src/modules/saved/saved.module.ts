import { Module } from '@nestjs/common';
import { BusinessModule } from '../business/index.js';
import { CartModule } from '../cart/index.js';
import { CatalogueModule } from '../catalogue/index.js';
import { CartAdditionsService } from './cart-additions.service.js';
import { PurchaseListsService } from './purchase-lists.service.js';
import {
  PurchaseListsController,
  ReorderController,
  WishlistController,
} from './saved.controller.js';
import { WishlistService } from './wishlist.service.js';

/**
 * What a signed-in buyer keeps for later: a wish list, purchase lists, and the two ways of
 * putting lines back into the cart (an earlier order, a purchase list).
 *
 * It owns no price and no stock. A saved product is shown as the catalogue's own card, a
 * listed size is read with the catalogue's own conditions, and lines go into a cart only
 * through `CartService.add`. Nothing here places an order.
 */
@Module({
  imports: [CatalogueModule, CartModule, BusinessModule],
  controllers: [WishlistController, PurchaseListsController, ReorderController],
  providers: [WishlistService, PurchaseListsService, CartAdditionsService],
})
export class SavedModule {}
