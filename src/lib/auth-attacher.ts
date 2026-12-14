import { createMiddleware } from "@tanstack/react-start";
import { getActiveAuthToken } from "@/lib/firebase";

export const attachAppAuth = createMiddleware({ type: "function" }).client(async ({ next }) => {
  const token = await getActiveAuthToken();
  return next({
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
});
