import { Logo } from './logo';

export function SiteFooter() {
  return (
    <footer className="mt-16 border-t bg-muted/40">
      <div className="mx-auto max-w-7xl px-4 py-9 sm:px-6">
        <div className="max-w-sm">
          <Logo />
          <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
            Практические инструкции для системных администраторов, сетевых инженеров и DevOps.
            Проверено в реальной инфраструктуре.
          </p>
        </div>
      </div>
      <div className="border-t">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-5 text-xs text-muted-foreground sm:px-6">
          <span>© {new Date().getFullYear()} SkyTech.ru</span>
          <span>Материалы сайта предназначены для IT-специалистов</span>
        </div>
      </div>
    </footer>
  );
}
