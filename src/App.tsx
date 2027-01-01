// React import removed - not needed in this file
import { HashRouter as Router, Route, Routes } from 'react-router-dom';
import MarkdownToPDF from './components/documents/MarkdownToPDF';
import { ErrorBoundary } from './components/ErrorBoundary';
import Layout from './components/Layout';
import { InvestmentTracker } from './components/projects/investment-tracker';
import ROICalculator from './components/projects/ROICalculator';
import ScrollToTop from './components/ScrollToTop';
import ToolWrapper from './components/ToolWrapper';
import Moved, { MOVED } from './components/Moved';
import Akotchi from './games/akotchi/Akotchi';

function App() {
  return (
    <ErrorBoundary>
      <Router>
        <ScrollToTop />
        <Layout>
          <Routes>
            {Object.entries(MOVED).map(([path, to]) => (
              <Route key={path} path={path} element={<Moved to={to} />} />
            ))}
            <Route
              path="/finance/investment-tracker"
              element={
                <ToolWrapper>
                  <InvestmentTracker />
                </ToolWrapper>
              }
            />
            <Route
              path="/finance/roi-calculator"
              element={
                <ToolWrapper>
                  <ROICalculator />
                </ToolWrapper>
              }
            />
            <Route
              path="/documents/markdown-to-pdf"
              element={
                <ToolWrapper>
                  <MarkdownToPDF />
                </ToolWrapper>
              }
            />
            <Route
              path="/games/akotchi"
              element={
                <ToolWrapper>
                  <Akotchi />
                </ToolWrapper>
              }
            />
            <Route
              path="/games/akotchi/share"
              element={
                <ToolWrapper>
                  <Akotchi />
                </ToolWrapper>
              }
            />
            {/* 404 Route - Catch all invalid URLs */}
            <Route
              path="*"
              element={
                <>
                  <h1>Page not found</h1>
                  <p>
                    <a href="index.html#toolbox">See all the tools</a>
                  </p>
                </>
              }
            />
          </Routes>
        </Layout>
      </Router>
    </ErrorBoundary>
  );
}

export default App;
