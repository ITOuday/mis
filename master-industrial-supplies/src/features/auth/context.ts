import { createContext } from "react";
import type { Session, User } from "@supabase/supabase-js";
import type { supabase } from "./client";

export type AuthContextValue = {
  client: typeof supabase;
  session: Session | null;
  user: User | null;
  loading: boolean;
  sessionError: string;
};

export const AuthContext = createContext<AuthContextValue | null>(null);
