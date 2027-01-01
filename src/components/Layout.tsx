import React from 'react';
import { useRouteBasedTitle } from '../utils/documentUtils';

const Layout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  useRouteBasedTitle();

  return (
    <>
      <nav className="bar" aria-label="Main">
        <a className="name" href="index.html">
          Algimantas Krasauskas
        </a>
        <a href="index.html#toolbox">Tools</a>
        <a href="index.html#work">Work</a>
        <a href="index.html#books">Books</a>
        <a href="research.html">Research</a>
        <a href="about.html">About</a>
      </nav>
      <main>{children}</main>
      <footer>
        <nav className="links" aria-label="Profiles and privacy">
          <a href="https://github.com/Algiras">GitHub</a>
          <a href="https://www.linkedin.com/in/asimplek">LinkedIn</a>
          <a href="author/">Author</a>
          <a href="privacy.html">Privacy and terms</a>
        </nav>
      </footer>
    </>
  );
};

export default Layout;
