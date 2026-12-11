import { loaders } from 'app-pages';
import { getPostBySlug } from '../content/blog';
import { stripLanguagePrefix } from '../seo/localePaths';

/** Which lazy page serves which language-neutral path. */
const LAZY_PAGE_BY_PATH = {
    '/blog': 'BlogIndexPage',
    '/booking': 'BookingPage',
    '/booking/success': 'BookingSuccessPage',
    '/booking/status': 'BookingStatusPage',
    '/privacy': 'PrivacyPolicyPage',
    '/terms': 'TermsPage',
    '/login': 'LoginPage',
    '/register': 'RegisterPage',
    '/forgot-password': 'ForgotPasswordPage',
    '/reset-password': 'ResetPasswordPage',
    '/unauthorized': 'UnauthorizedPage'
};

/**
 * Fetches what the page at `pathname` needs (its lazy page chunk and, for an article, the article body)
 * so the first render can match the prerendered HTML instead of suspending or showing a skeleton.
 * `pathname` has no deployment base. Resolves when everything is in; rejections are the caller's to ignore.
 */
export const preloadRoute = (pathname, language) => {
    const path = stripLanguagePrefix(pathname).replace(/(.)\/+$/, '$1');
    const post = /^\/blog\/([^/]+)$/.exec(path);
    if (post) return Promise.all([loaders.BlogPostPage(), getPostBySlug(post[1], language)]);
    const name = LAZY_PAGE_BY_PATH[path];
    return name ? loaders[name]() : Promise.resolve();
};
