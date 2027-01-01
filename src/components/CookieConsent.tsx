import { Button, Group, Paper, Text } from '@mantine/core';
import React, { useEffect, useState } from 'react';
import { setAnalyticsConsent } from '../utils/analytics';

// Key for tracking if the consent banner has been shown across the entire site
const COOKIE_CONSENT_SHOWN_KEY = 'site_cookie_consent_shown';

const CookieConsent: React.FC = () => {
  const [showConsent, setShowConsent] = useState(false);

  useEffect(() => {
    // Check if user has already given consent
    const hasConsentBannerBeenShown = localStorage.getItem(
      COOKIE_CONSENT_SHOWN_KEY
    );
    if (!hasConsentBannerBeenShown) {
      setShowConsent(true);
    }
  }, []);

  const handleAnswer = (allowed: boolean) => {
    localStorage.setItem(COOKIE_CONSENT_SHOWN_KEY, 'true');
    setAnalyticsConsent(allowed);
    setShowConsent(false);
  };

  if (!showConsent) return null;

  return (
    <Paper
      shadow="lg"
      p="md"
      radius="md"
      style={{
        position: 'fixed',
        bottom: 16,
        left: 16,
        right: 16,
        zIndex: 1000,
        maxWidth: 600,
        margin: '0 auto',
      }}
    >
      <Group justify="space-between" align="flex-start" gap="md">
        <Text size="sm" style={{ flex: 1 }}>
          Results here are estimates, not financial, tax or legal advice. May
          Google Analytics use cookies to count visits?{' '}
          <a href="privacy.html">Privacy and terms</a>
        </Text>
        <Group gap="xs">
          <Button
            variant="default"
            size="sm"
            onClick={() => handleAnswer(true)}
          >
            Allow
          </Button>
          <Button
            variant="default"
            size="sm"
            onClick={() => handleAnswer(false)}
          >
            Don&apos;t allow
          </Button>
        </Group>
      </Group>
    </Paper>
  );
};

export default CookieConsent;
