import type { ReactNode } from "react";

type SectionProps = {
  title: string;
  subtitle?: string;
  children: ReactNode;
};

export const Section = ({ title, subtitle, children }: SectionProps) => {
  return (
    <section className="studio-card p-5 sm:p-6">
      <div className="mb-4 space-y-1">
        <h2 className="text-lg font-semibold text-white">{title}</h2>
        {subtitle ? <p className="text-sm text-slate-300">{subtitle}</p> : null}
      </div>
      <div className="text-sm text-slate-200">{children}</div>
    </section>
  );
};
