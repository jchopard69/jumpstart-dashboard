"use client";

import { clientHref } from "@/lib/client-href";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { cn } from "@/lib/utils";

type NavLinkProps = {
  href: string;
  children: React.ReactNode;
  className?: string;
};

export function NavLink({ href, children, className }: NavLinkProps) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const isActive = pathname === href || pathname.startsWith(href + "/");

  return (
    <Link
      href={clientHref(href, pathname, searchParams)}
      aria-current={isActive ? "page" : undefined}
      className={cn(
        "nav-pill transition-colors",
        isActive && "nav-pill-active font-medium",
        className
      )}
    >
      {children}
    </Link>
  );
}
