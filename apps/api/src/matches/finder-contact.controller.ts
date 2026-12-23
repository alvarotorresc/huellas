// Routes that need no account, only the token of an email. It travels in the body,
// so that no address or access log keeps it.
import {
  contactAnswerSchema,
  contactLinkSchema,
  contactUndoSchema,
  finderContactSchema,
} from '@huellas/shared';
import type { ContactAnswer, ContactLink, ContactUndo, FinderContact } from '@huellas/shared';
import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { NoStore } from '../common/no-store.js';
import { Respond, ZodPipe } from '../common/validation.js';
import { FinderContactService } from './finder-contact.service.js';

@Controller('v1/contact-requests')
@NoStore()
export class FinderContactController {
  constructor(private readonly finder: FinderContactService) {}

  @Post('view')
  @HttpCode(200)
  @Respond(finderContactSchema)
  view(@Body(new ZodPipe(contactLinkSchema)) { token }: ContactLink): Promise<FinderContact> {
    return this.finder.view(token);
  }

  @Post('answer')
  @HttpCode(200)
  @Respond(finderContactSchema)
  answer(@Body(new ZodPipe(contactAnswerSchema)) body: ContactAnswer): Promise<FinderContact> {
    return this.finder.answer(body);
  }

  @Post('undo')
  @HttpCode(200)
  @Respond(finderContactSchema)
  undo(@Body(new ZodPipe(contactUndoSchema)) body: ContactUndo): Promise<FinderContact> {
    return this.finder.undo(body);
  }
}
