import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import type { AuthenticatedRequest } from '../auth/session.guard';

@Injectable()
export class NotificationAccountGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const account = request.headers['x-notification-account'];
    if (account !== undefined && account !== request.user.id) {
      throw new UnauthorizedException('Your notification session has changed');
    }
    return true;
  }
}
