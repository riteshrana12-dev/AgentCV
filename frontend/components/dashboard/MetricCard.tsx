import type { LucideIcon } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";

export function MetricCard({
  label,
  value,
  detail,
  icon: Icon,
  accent = "lime",
}: {
  label: string;
  value: string | number;
  detail: string;
  icon: LucideIcon;
  accent?: "lime" | "lavender" | "peach";
}) {
  const reduceMotion = useReducedMotion();
  return (
    <motion.article
      className={`dashboard-metric dashboard-metric--${accent}`}
      initial={reduceMotion ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: reduceMotion ? 0 : 0.24 }}
      whileHover={reduceMotion ? undefined : { y: -3 }}
    >
      <div className="dashboard-metric-top"><span>{label}</span><i><Icon aria-hidden="true" /></i></div>
      <strong data-metric>{value}</strong>
      <small>{detail}</small>
    </motion.article>
  );
}
