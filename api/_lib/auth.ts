import { verifyToken } from '@clerk/backend';
import { ApiError, mustEnv } from './http';

export type AuthedUser = { userId: string; token: string };

export async function requireUser(request: Request): Promise<AuthedUser> {
  const header = request.headers.get('authorization') ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!token) throw new ApiError(401, 'unauthorized', 'Please sign in again.');
  try {
    const webOrigin = (process.env.EXPO_PUBLIC_WEBAPP_URL ?? '').replace(/[/]$/, '');
    const result: unknown = await verifyToken(token, {
      secretKey: mustEnv('CLERK_SECRET_KEY'),
      authorizedParties: webOrigin ? [webOrigin] : undefined,
    });
    const resObj = result as { data?: { sub?: string }; errors?: unknown[]; sub?: string } | null;
    const payload = resObj && typeof resObj === 'object' && 'data' in resObj ? resObj.data : resObj;
    if (resObj?.errors?.length || !payload?.sub) throw new Error('invalid token');
    return { userId: String(payload.sub), token };
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError(401, 'unauthorized', 'Please sign in again.');
  }
}
