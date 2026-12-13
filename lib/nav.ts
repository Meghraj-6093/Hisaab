import { type Href, router } from 'expo-router';

/**
 * Back that also works when the screen was opened directly (a link, a
 * notification, or a page refresh) and there is nothing to go back to.
 */
export function goBack(fallback: Href = '/rooms') {
  if (router.canGoBack()) router.back();
  else router.replace(fallback);
}
