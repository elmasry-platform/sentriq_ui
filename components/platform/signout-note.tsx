"use client"
/** Message while signing out, and the "Sign out anyway" choice after the wipe failed. */
export function SignOutNote({ state, lang, onAnyway }: { state: "busy" | "failed"; lang: "en" | "ar"; onAnyway: () => void }) {
  const ar = lang === "ar"
  return <div className="platform-signout-note" role="alert" dir={ar ? "rtl" : "ltr"}>
    <p>{state === "busy"
      ? (ar ? "جارٍ تسجيل الخروج وحذف الملفات المحفوظة على هذا الهاتف..." : "Signing out and removing saved files from this phone...")
      : (ar ? "تعذر حذف الملفات المحفوظة على هذا الهاتف، لذلك لم يتم تسجيل الخروج." : "Could not remove the saved files from this phone, so you are not signed out.")}</p>
    {state === "failed" && <>
      <p>{ar ? "يمكنك المحاولة مرة أخرى، أو تسجيل الخروج الآن. سيتم حذف الملفات عند تسجيل الدخول التالي." : "Try again, or sign out now. The files are removed at the next sign-in."}</p>
      <button type="button" className="button-outline" onClick={onAnyway}>{ar ? "تسجيل الخروج على أي حال" : "Sign out anyway"}</button>
    </>}
  </div>
}
