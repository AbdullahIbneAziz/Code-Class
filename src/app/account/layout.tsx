import { Suspense } from "react";
import { AppHeader, HeaderFrame } from "@/components/AppHeader";

export default function AccountLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Suspense fallback={<HeaderFrame variant="account" />}>
        <AppHeader variant="account" />
      </Suspense>
      {children}
    </>
  );
}
