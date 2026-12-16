import { Controller, Get, Header, HttpCode, HttpStatus, Param, Patch, Query, UseGuards } from '@nestjs/common';
import { ParseObjectIdPipe } from '@nestjs/mongoose';
import { Types } from 'mongoose';
import { CurrentUser } from '../auth/current-user.decorator';
import type { CurrentAccount } from '../auth/current-user.decorator';
import { SessionGuard } from '../auth/session.guard';
import { SessionOriginGuard } from '../auth/session-origin.guard';
import { ListNotificationsDto } from './dto/list-notifications.dto';
import { NotificationAccountGuard } from './notification-account.guard';
import { NotificationInbox } from './notifications.service';

@Controller('notifications')
@UseGuards(SessionGuard, NotificationAccountGuard)
export class NotificationsController {
  constructor(private readonly inbox: NotificationInbox) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  list(@CurrentUser() user: CurrentAccount, @Query() query: ListNotificationsDto) {
    return this.inbox.list(new Types.ObjectId(user.id), query);
  }

  @Patch('read-all')
  @UseGuards(SessionOriginGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  markAllRead(@CurrentUser() user: CurrentAccount) {
    return this.inbox.markAllRead(new Types.ObjectId(user.id));
  }

  @Patch(':id/read')
  @UseGuards(SessionOriginGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  markRead(@CurrentUser() user: CurrentAccount, @Param('id', ParseObjectIdPipe) id: Types.ObjectId) {
    return this.inbox.markRead(new Types.ObjectId(user.id), id);
  }
}
