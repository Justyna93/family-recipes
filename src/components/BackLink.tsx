"use client";

import { useRouter } from "next/navigation";

/**
 * Goes back to whatever the user was looking at before — a filtered recipe
 * list, the calendar, anything. Falls back to the recipe list when there is
 * no history to go back to (opening a shared link in a fresh tab).
 */
export default function BackLink() {
  const router = useRouter();

  function goBack() {
    if (window.history.length > 1) {
      router.back();
    } else {
      router.push("/");
    }
  }

  return (
    <button
      type="button"
      onClick={goBack}
      className="inline-flex items-center text-sm text-stone-500 dark:text-stone-400 hover:text-amber-600 dark:hover:text-amber-400 transition-colors"
    >
      <svg className="w-4 h-4 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
      </svg>
      Back
    </button>
  );
}
