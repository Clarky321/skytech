import { Module } from '@nestjs/common';
import { AuthorsModule } from '../authors/authors.module.js';
import { MediaModule } from '../media/media.module.js';
import { TaxonomyModule } from '../taxonomy/taxonomy.module.js';
import { UsersModule } from '../users/users.module.js';
import { ContentAdminController, ContentPublicController } from './content.controller.js';
import { ContentQueryService } from './content-query.service.js';
import { ContentService } from './content.service.js';
import { LibraryManagementController } from './library-management.controller.js';
import { LibraryController } from './library.controller.js';
import { SearchService, SearchController } from './search.service.js';

@Module({
  imports: [TaxonomyModule, AuthorsModule, MediaModule, UsersModule],
  controllers: [
    ContentAdminController,
    ContentPublicController,
    LibraryController,
    LibraryManagementController,
    SearchController,
  ],
  providers: [ContentService, ContentQueryService, SearchService],
  exports: [ContentService],
})
export class ContentModule {}
