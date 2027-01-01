import { useEffect } from 'react';

/** The front page is public/index.html, outside this app. */
const FrontPage = () => {
  useEffect(() => {
    window.location.replace('index.html');
  }, []);
  return null;
};

export default FrontPage;
