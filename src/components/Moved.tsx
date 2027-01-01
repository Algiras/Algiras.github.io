import { useEffect } from 'react';

/** Old addresses, and the page outside this app that replaced each one. */
export const MOVED: Record<string, string> = {
  '/': 'index.html',
  '/about': 'about.html',
  '/research': 'research.html',
  '/games': 'index.html#play',
  '/documents': 'documents.html',
  '/finance': 'index.html#toolbox',
  '/dashboard': 'index.html#toolbox',
  '/calculator-demo': 'index.html#toolbox',
  '/finance/investment-calculator': 'invest.html',
  '/finance/loan-comparison': 'loans.html',
  '/finance/mortgage-calculator': 'loans.html',
  '/finance/refinance': 'loans.html',
  '/finance/retirement-planner': 'retire.html',
  '/finance/debt-payoff': 'debts.html',
  '/finance/roi-calculator': 'return.html',
  '/finance/investment-tracker': 'tracker.html',
};

const Moved = ({ to }: { to: string }) => {
  useEffect(() => {
    window.location.replace(to);
  }, [to]);
  return null;
};

export default Moved;
