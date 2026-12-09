import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { buildCspHeader } from '@/lib/csp';
import { getPublicEnv } from '@/lib/env';
import { createAdminSupabaseClient } from '@/lib/supabase/admin';
import type { Database, UserRole } from '@/types/database';

const ROLE_HOME: Record<UserRole, string> = {
  patient: '/patient',
  health_worker: '/health-worker',
  doctor: '/doctor',
  pharmacist: '/pharmacy',
  admin: '/admin',
};

const PORTAL_PREFIX_ROLE: Array<{ prefix: string; role: UserRole }> = [
  { prefix: '/patient', role: 'patient' },
  { prefix: '/health-worker', role: 'health_worker' },
  { prefix: '/doctor', role: 'doctor' },
  { prefix: '/pharmacy', role: 'pharmacist' },
  { prefix: '/admin', role: 'admin' },
];

function requiredRoleForPath(pathname: string): UserRole | null {
  for (const entry of PORTAL_PREFIX_ROLE) {
    if (pathname === entry.prefix || pathname.startsWith(`${entry.prefix}/`)) {
      return entry.role;
    }
  }
  return null;
}

function redirectWithCsp(url: URL, cspHeader: string): NextResponse {
  const res = NextResponse.redirect(url);
  res.headers.set('Content-Security-Policy', cspHeader);
  return res;
}

export async function proxy(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString('base64');
  const isDev = process.env.NODE_ENV === 'development';
  const cspHeader = buildCspHeader(nonce, isDev);

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);
  requestHeaders.set('Content-Security-Policy', cspHeader);

  let response = NextResponse.next({
    request: {
      headers: requestHeaders,
    },
  });
  response.headers.set('Content-Security-Policy', cspHeader);

  const pathname = request.nextUrl.pathname;
  const expectedRole = requiredRoleForPath(pathname);
  if (!expectedRole) {
    return response;
  }

  try {
    const { NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY } = getPublicEnv();
    const supabase = createServerClient<Database>(
      NEXT_PUBLIC_SUPABASE_URL,
      NEXT_PUBLIC_SUPABASE_ANON_KEY,
      {
        cookies: {
          getAll() {
            return request.cookies.getAll();
          },
          setAll(cookiesToSet: { name: string; value: string; options: CookieOptions }[]) {
            cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
            response = NextResponse.next({
              request: { headers: requestHeaders },
            });
            response.headers.set('Content-Security-Policy', cspHeader);
            cookiesToSet.forEach(({ name, value, options }) =>
              response.cookies.set(name, value, options)
            );
          },
        },
      }
    );

    const {
      data: { user: authUser },
    } = await supabase.auth.getUser();

    if (!authUser) {
      const loginUrl = new URL('/login', request.url);
      loginUrl.searchParams.set('next', pathname);
      return redirectWithCsp(loginUrl, cspHeader);
    }

    const admin = createAdminSupabaseClient();
    const { data: userRow } = await admin
      .schema('core')
      .from('users')
      .select('id, role, status')
      .eq('auth_id', authUser.id)
      .maybeSingle();

    if (!userRow) {
      const loginUrl = new URL('/login', request.url);
      return redirectWithCsp(loginUrl, cspHeader);
    }

    if (userRow.status === 'suspended') {
      const loginUrl = new URL('/login', request.url);
      loginUrl.searchParams.set('suspended', '1');
      return redirectWithCsp(loginUrl, cspHeader);
    }

    if (userRow.status !== 'active') {
      const loginUrl = new URL('/login', request.url);
      loginUrl.searchParams.set('pending', '1');
      return redirectWithCsp(loginUrl, cspHeader);
    }

    if (
      userRow.role === 'health_worker' ||
      userRow.role === 'doctor' ||
      userRow.role === 'pharmacist'
    ) {
      const { data: staffRow } = await admin
        .schema('core')
        .from('staff')
        .select('verified_at')
        .eq('user_id', userRow.id)
        .maybeSingle();

      if (!staffRow?.verified_at) {
        const loginUrl = new URL('/login', request.url);
        loginUrl.searchParams.set('pending', '1');
        return redirectWithCsp(loginUrl, cspHeader);
      }
    }

    if (userRow.role !== expectedRole) {
      return redirectWithCsp(new URL(ROLE_HOME[userRow.role], request.url), cspHeader);
    }

    return response;
  } catch {
    const loginUrl = new URL('/login', request.url);
    return redirectWithCsp(loginUrl, cspHeader);
  }
}

export const config = {
  matcher: [
    {
      source:
        '/((?!api|_next/static|_next/image|favicon.ico|sw.js|manifest.webmanifest|.*\\.(?:svg|png|jpg|jpeg|webp|ico)$).*)',
      missing: [
        { type: 'header', key: 'next-router-prefetch' },
        { type: 'header', key: 'purpose', value: 'prefetch' },
      ],
    },
  ],
};
