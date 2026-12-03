import { router } from 'expo-router';

// Closes a modal route (trade/product/seller). A deep link or a cold-start push
// tap can open one with nothing beneath it, so fall back to the marketplace.
export function closeModalRoute() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}
