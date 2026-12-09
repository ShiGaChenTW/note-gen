"use client";

import { useState, type ReactNode, type HTMLAttributes } from "react";
import { cn } from "@/lib/utils";
import { motion, AnimatePresence } from "framer-motion";


const AnimatedMenuToggle = ({
  toggle,
  isOpen,
  label,
}: {
  toggle: () => void;
  isOpen: boolean;
  label: string;
}) => (
  <button
    onClick={toggle}
    type="button"
    aria-label={label}
    aria-expanded={isOpen}
    className="relative z-50 rounded-(--r-ctl) p-1 outline-none focus-visible:ring-1 focus-visible:ring-ring"
  >
    <motion.div animate={{ y: isOpen ? 13 : 0 }} transition={{ duration: 0.3 }}>
      <motion.svg
        width="20"
        height="20"
        viewBox="0 0 24 24"
        initial="closed"
        animate={isOpen ? "open" : "closed"}
        transition={{ duration: 0.3 }}
        className="text-ink"
      >
        <motion.path
          fill="transparent"
          strokeWidth="3"
          stroke="currentColor"
          strokeLinecap="round"
          variants={{
            closed: { d: "M 2 2.5 L 22 2.5" },
            open: { d: "M 3 16.5 L 17 2.5" },
          }}
        />
        <motion.path
          fill="transparent"
          strokeWidth="3"
          stroke="currentColor"
          strokeLinecap="round"
          variants={{
            closed: { d: "M 2 12 L 22 12", opacity: 1 },
            open: { opacity: 0 },
          }}
          transition={{ duration: 0.2 }}
        />
        <motion.path
          fill="transparent"
          strokeWidth="3"
          stroke="currentColor"
          strokeLinecap="round"
          variants={{
            closed: { d: "M 2 21.5 L 22 21.5" },
            open: { d: "M 3 2.5 L 17 16.5" },
          }}
        />
      </motion.svg>
    </motion.div>
  </button>
);

// Installed via `21st add preetsuthar17/sidebar`, adapted for ALMNC-130.
// Source: https://21st.dev/@preetsuthar17/components/sidebar
// Demo content becomes slots; embedded mode delegates width/collapse to Main's panels.
interface SidebarProps extends Omit<HTMLAttributes<HTMLDivElement>, "children"> {
  header: ReactNode;
  navigation: ReactNode;
  children: ReactNode;
  footer: ReactNode;
  embedded?: boolean;
  menuLabel?: string;
}

const Sidebar = ({ header, navigation, children, footer, embedded = false, menuLabel = "Menu", className, ...props }: SidebarProps) => {
  const [isOpen, setIsOpen] = useState(false);

  const mobileSidebarVariants = {
    hidden: { x: "-100%" },
    visible: { x: 0 },
  };

  const toggleSidebar = () => setIsOpen(!isOpen);

  return (
    <div {...props} className={cn(embedded ? "flex h-full min-h-0 w-full flex-col bg-chrome text-ink" : "flex h-dvh", className)}>
      {/* Mobile Sidebar */}
      <AnimatePresence>
        {!embedded && isOpen && (
          <motion.div
            initial="hidden"
            animate="visible"
            exit="hidden"
            variants={mobileSidebarVariants}
            transition={{ duration: 0.3 }}
            className="md:hidden fixed inset-0 z-50 bg-chrome text-ink"
          >
            <div className="flex flex-col h-full">
              {header}
              <div className="flex min-h-0 flex-1 flex-col px-3">{navigation}{children}</div>
              {footer}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Desktop Sidebar */}
      <div className={cn("flex-col bg-chrome text-ink", embedded ? "flex h-full min-h-0 w-full" : "hidden md:flex fixed top-0 left-0 h-full w-64 border-r border-line")}>
        {header}
        <div className="flex min-h-0 flex-1 flex-col px-3">{navigation}{children}</div>
        {footer}
      </div>

      {!embedded && <div className="flex-1 md:ml-64">
        <div className="flex items-center justify-between border-b border-line bg-chrome p-3 text-ink md:hidden">
          <span className="text-ui-compact">{menuLabel}</span>
          <AnimatedMenuToggle label={menuLabel} toggle={toggleSidebar} isOpen={isOpen} />
        </div>
      </div>}
    </div>
  );
};

export { Sidebar };
