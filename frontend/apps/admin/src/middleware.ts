import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

export function middleware(request: NextRequest) {
    const { pathname } = request.nextUrl;

    // Public routes that don't satisfy authentication
    const publicRoutes = ['/login', '/forgot-password', '/register'];

    // Check if the current route is public
    const isPublicRoute = publicRoutes.some(route => pathname.startsWith(route));

    // Check if token exists in cookies (simple check for now)
    const token = request.cookies.get('token')?.value;

    // Protect all routes except public ones and static assets
    if (!isPublicRoute && !pathname.startsWith('/_next') && !pathname.includes('.')) {
        if (!token) {
            // Redirect to login if no token
            const url = new URL('/login', request.url);
            url.searchParams.set('callbackUrl', encodeURI(pathname));
            return NextResponse.redirect(url);
        }
    }

    // Redirect to dashboard if logged in and trying to access login page
    if (isPublicRoute && token) {
        return NextResponse.redirect(new URL('/dashboard', request.url));
    }

    return NextResponse.next();
}

export const config = {
    matcher: ['/((?!api|_next/static|_next/image|favicon.ico).*)'],
};
