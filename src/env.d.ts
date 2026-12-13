/// <reference types="astro/client" />

declare namespace App {
  interface Locals {
    /** 本文の部品（下線・空欄・図）が参照する，いま描いている問の情報 */
    problem?: {
      id: string;
      targets: Record<string, { id: string; label: string }>;
      zoom?: boolean; // 図をタップで拡大できるか（演習画面だけ）
    };
  }
}
