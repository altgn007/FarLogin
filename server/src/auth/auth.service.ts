import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../prisma/prisma.service.js';
import { verifyPassword } from './password.js';

/** What a valid access token tells us about the caller. */
export interface AuthUser {
  id: string;
  username: string;
}

interface TokenClaims {
  sub: string;
  username: string;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
  ) {}

  /** Returns an access token, or null when the username or password is wrong. */
  async login(username: string, password: string): Promise<string | null> {
    const user = await this.prisma.user.findUnique({ where: { username } });
    const valid = await verifyPassword(password, user?.passwordHash);
    if (!valid || !user) return null;

    const claims: TokenClaims = { sub: user.id, username: user.username };
    return this.jwt.signAsync(claims);
  }

  /** Verifies a token's signature and expiry. Throws if it is invalid. */
  async verifyToken(token: string): Promise<AuthUser> {
    const claims = await this.jwt.verifyAsync<TokenClaims>(token);
    return { id: claims.sub, username: claims.username };
  }
}
