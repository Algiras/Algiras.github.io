import { Stack } from '@mantine/core';
import React from 'react';

const ToolWrapper: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <Stack gap="xl">{children}</Stack>
);

export default ToolWrapper;
