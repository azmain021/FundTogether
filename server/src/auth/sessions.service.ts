import { Injectable, UnauthorizedException } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { createHash, randomBytes } from 'node:crypto';
import { Connection, Model, Types, type ClientSession } from 'mongoose';
import { AuditWriter } from '../audit/audit-writer.service';
import { AuditAction, UserRole } from '../common/enums';
import { User } from '../users/schemas/user.schema';
import { publicUser } from './public-user';
import { Session } from './schemas/session.schema';

export const SESSION_COOKIE = 'fundtogether_session';
export const SESSION_DURATION_MS = 8 * 60 * 60 * 1000;

export function sessionToken(cookie: string | undefined): string | undefined {
  const value = cookie?.split(';').map(part => part.trim())
    .find(part => part.startsWith(`${SESSION_COOKIE}=`))?.slice(SESSION_COOKIE.length + 1);
  return value && /^[a-f0-9]{64}$/.test(value) ? value : undefined;
}

@Injectable()
export class SessionsService {
  constructor(
    @InjectModel(Session.name) private readonly sessionModel: Model<Session>,
    @InjectModel(User.name) private readonly userModel: Model<User>,
    @InjectConnection() private readonly connection: Connection,
    private readonly audit: AuditWriter,
  ) {}

  // # Session creation
  async create(userId: string, credentialVersion = 0, session?: ClientSession): Promise<string> {
    const token = randomBytes(32).toString('hex');
    const fields = {
      userId: new Types.ObjectId(userId),
      tokenHash: this.hash(token),
      expiresAt: new Date(Date.now() + SESSION_DURATION_MS),
      credentialVersion,
    };
    if (session) await this.sessionModel.create([fields], { session });
    else await this.sessionModel.create(fields);
    return token;
  }

  async startAdminLogin(userId: string, credentialVersion: number, previousToken: string | undefined): Promise<string> {
    return this.connection.transaction(async session => {
      const id = new Types.ObjectId(userId);
      const admin = await this.userModel.exists({
        _id: id, isActive: true, role: UserRole.Admin,
        credentialVersion: credentialVersion === 0 ? { $in: [0, null] } : credentialVersion,
      }).session(session).exec();
      if (!admin) throw new UnauthorizedException('Please log in to continue');
      const token = await this.create(userId, credentialVersion, session);
      await this.revoke(previousToken, session);
      await this.audit.record({ actor: { id, role: UserRole.Admin }, action: AuditAction.AdminLogin, entityType: 'user', entityId: id }, session);
      return token;
    });
  }

  // # Session validation
  async currentUser(token: string | undefined) {
    if (!token) throw new UnauthorizedException('Please log in to continue');
    const session = await this.sessionModel.findOne({
      tokenHash: this.hash(token),
      expiresAt: { $gt: new Date() },
    }).exec();
    if (!session) throw new UnauthorizedException('Your session has expired. Please log in again');
    const user = await this.userModel.findById(session.userId).exec();
    if (!user?.isActive || (user.credentialVersion ?? 0) !== (session.credentialVersion ?? 0)) {
      throw new UnauthorizedException('Please log in to continue');
    }
    return publicUser(user);
  }

  async revoke(token: string | undefined, session?: ClientSession): Promise<void> {
    if (!token) return;
    const query = this.sessionModel.deleteOne({ tokenHash: this.hash(token) });
    if (session) query.session(session);
    await query.exec();
  }

  private hash(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }
}
