/** First focusable element on a page: jumps past the header to the layout's id="content" wrapper. Hidden until focused. */
export function SkipLink() {
  return (
    <a
      href="#content"
      className="sr-only rounded-[14px] border-2 border-outline bg-sun px-4 py-2 font-display font-bold text-on-fill focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50"
    >
      Skip to content
    </a>
  );
}
