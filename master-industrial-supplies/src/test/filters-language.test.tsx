import { afterEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { User } from "@supabase/supabase-js";
import { AuthContext, type AuthContextValue } from "@/features/auth/context";
import { StoreProvider, useStore } from "@/features/store/state";
import {
  accountLang,
  langCookie,
  parseLang,
  readLangCookie,
  DEFAULT_LANG,
} from "@/features/store/lang";
import { LanguageAccountSync } from "@/features/store/LanguageAccountSync";
import { CatalogPage } from "@/features/store/CatalogPage";

// TEST ONLY; nothing here talks to Supabase.

function clearLangCookie() {
  document.cookie = "mis-lang=; Path=/; Max-Age=0";
}
afterEach(() => {
  cleanup();
  localStorage.clear();
  clearLangCookie();
});

function client() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
}

function LangProbe() {
  const { lang, setLang } = useStore();
  return (
    <>
      <span data-testid="lang">{lang}</span>
      <button onClick={() => setLang(lang === "en" ? "ar" : "en")}>
        toggle
      </button>
    </>
  );
}

describe("language cookie helpers", () => {
  it("reads and writes the language cookie", () => {
    expect(readLangCookie("a=1; mis-lang=ar; b=2")).toBe("ar");
    expect(readLangCookie("mis-lang=fr")).toBeNull();
    expect(readLangCookie("")).toBeNull();
    // New visitors (no saved choice) get Arabic.
    expect(DEFAULT_LANG).toBe("ar");
    expect(langCookie("ar")).toMatch(
      /^mis-lang=ar; Path=\/; Max-Age=\d+; SameSite=Lax$/,
    );
    expect(parseLang("en")).toBe("en");
    expect(parseLang(undefined)).toBeNull();
    expect(accountLang({ preferred_lang: "ar" })).toBe("ar");
    expect(accountLang({ preferred_lang: 3 })).toBeNull();
    expect(accountLang(null)).toBeNull();
  });
});

describe("store language", () => {
  it("starts in the language the server rendered and remembers changes in the cookie", async () => {
    render(
      <StoreProvider initialLang="ar">
        <LangProbe />
      </StoreProvider>,
    );
    expect(screen.getByTestId("lang")).toHaveTextContent("ar");
    await waitFor(() => expect(readLangCookie(document.cookie)).toBe("ar"));
    fireEvent.click(screen.getByText("toggle"));
    await waitFor(() => expect(readLangCookie(document.cookie)).toBe("en"));
    expect(localStorage.getItem("mis-lang")).toBe("en");
    expect(document.documentElement.dir).toBe("ltr");
  });

  it("adopts an earlier saved choice once when there is no cookie yet", async () => {
    localStorage.setItem("mis-lang", "ar");
    render(
      <StoreProvider>
        <LangProbe />
      </StoreProvider>,
    );
    await waitFor(() =>
      expect(screen.getByTestId("lang")).toHaveTextContent("ar"),
    );
    expect(readLangCookie(document.cookie)).toBe("ar");
  });

  it("the cookie wins over an old saved copy", async () => {
    document.cookie = langCookie("en");
    localStorage.setItem("mis-lang", "ar");
    render(
      <StoreProvider initialLang="en">
        <LangProbe />
      </StoreProvider>,
    );
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.getByTestId("lang")).toHaveTextContent("en");
  });
});

describe("account language", () => {
  function renderSync(user: User | null, updateUser = vi.fn(async () => ({}))) {
    const auth: AuthContextValue = {
      client: { auth: { updateUser } } as unknown as AuthContextValue["client"],
      session: null,
      user,
      loading: false,
      sessionError: "",
    };
    const view = render(
      <StoreProvider initialLang="en">
        <AuthContext.Provider value={auth}>
          <LanguageAccountSync />
          <LangProbe />
        </AuthContext.Provider>
      </StoreProvider>,
    );
    return { updateUser, view };
  }

  it("applies the language saved in the customer's account on sign-in", async () => {
    const { updateUser } = renderSync({
      id: "u1",
      user_metadata: { preferred_lang: "ar" },
    } as unknown as User);
    await waitFor(() =>
      expect(screen.getByTestId("lang")).toHaveTextContent("ar"),
    );
    expect(updateUser).not.toHaveBeenCalled();
  });

  it("saves the language to the account when none is saved, and on later changes", async () => {
    const { updateUser } = renderSync({
      id: "u2",
      user_metadata: {},
    } as unknown as User);
    await waitFor(() =>
      expect(updateUser).toHaveBeenCalledWith({
        data: { preferred_lang: "en" },
      }),
    );
    fireEvent.click(screen.getByText("toggle"));
    await waitFor(() =>
      expect(updateUser).toHaveBeenCalledWith({
        data: { preferred_lang: "ar" },
      }),
    );
  });

  it("does nothing for visitors who are not signed in", async () => {
    const { updateUser } = renderSync(null);
    fireEvent.click(screen.getByText("toggle"));
    await new Promise((r) => setTimeout(r, 20));
    expect(updateUser).not.toHaveBeenCalled();
  });
});

describe("catalog filters", () => {
  function renderCatalog(node: ReactNode) {
    return render(
      <QueryClientProvider client={client()}>
        <StoreProvider>{node}</StoreProvider>
      </QueryClientProvider>,
    );
  }

  it("applies filters without reloading the page", async () => {
    const onApply = vi.fn();
    renderCatalog(<CatalogPage query={{ q: "gloves" }} onApply={onApply} />);
    fireEvent.click(screen.getByLabelText("In stock only"));
    const submit = new Event("submit", { bubbles: true, cancelable: true });
    screen
      .getByRole("button", { name: "Apply filters" })
      .closest("form")!
      .dispatchEvent(submit);
    expect(submit.defaultPrevented).toBe(true);
    expect(onApply).toHaveBeenCalledWith({ q: "gloves", inStock: true });
  });

  it("changing the department applies it at once and clears the subcategory", async () => {
    const onApply = vi.fn();
    renderCatalog(
      <CatalogPage query={{ category: 0, subcategory: 1 }} onApply={onApply} />,
    );
    const form = screen
      .getByRole("button", { name: "Apply filters" })
      .closest("form")!;
    form.requestSubmit = () =>
      form.dispatchEvent(
        new Event("submit", { bubbles: true, cancelable: true }),
      );
    fireEvent.change(screen.getByLabelText("Department"), {
      target: { value: "2" },
    });
    expect(onApply).toHaveBeenLastCalledWith({ category: 2 });
  });

  it("clears filters without reloading", async () => {
    const onApply = vi.fn();
    renderCatalog(
      <CatalogPage query={{ category: 1, inStock: true }} onApply={onApply} />,
    );
    const clear = screen.getByRole("link", { name: "Clear filters" });
    const click = new MouseEvent("click", { bubbles: true, cancelable: true });
    clear.dispatchEvent(click);
    expect(click.defaultPrevented).toBe(true);
    expect(onApply).toHaveBeenCalledWith({});
  });
});
