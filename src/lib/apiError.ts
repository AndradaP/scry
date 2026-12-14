// The generate-teardown Edge Function answers in three shapes:
//
//   429  { error: "daily_limit_exceeded", message: "You've used all 5..." }
//   400  { error: "Your teardown is too short to critique..." }
//   500  { error: "No content in Claude response" }   ← internal, never shown
//
// Only the first two are written for a reader. A 500 carries whatever
// error.message the function threw with (a retired model ID, a parse
// failure), which is useful in the Supabase logs and meaningless in the UI,
// so it is replaced with the generic line here.
export const GENERIC_ERROR = "Something went wrong. Please try again.";

export const readApiError = (status: number, body: unknown): string => {
  const payload = (body ?? {}) as { error?: unknown; message?: unknown };

  if (typeof payload.message === "string" && payload.message.trim()) {
    return payload.message;
  }
  if (status === 400 && typeof payload.error === "string" && payload.error.trim()) {
    return payload.error;
  }
  return GENERIC_ERROR;
};

// A 200 whose body carries no section content is a failure too: it renders as
// a teardown with every section blank, and saving it leaves a permanently
// empty entry in history. Callers check this before rendering or saving.
export const hasContent = (sections: { content: string }[]): boolean =>
  sections.some((s) => s.content.trim().length > 0);
