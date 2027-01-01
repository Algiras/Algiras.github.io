import { useCallback } from 'react';
import { useLocalStorage } from './useLocalStorage';

// Base interface for calculator data
interface BaseCalculatorData {
  lastUpdated: string;
  version: string;
}

export interface MarkdownDocumentData extends BaseCalculatorData {
  content: string;
  template: string;
  settings: {
    fontSize: number;
    lineHeight: number;
    includePageNumbers: boolean;
    includeHeader: boolean;
    includeFooter: boolean;
    headerText: string;
    footerText: string;
    pageSize: 'a4' | 'letter';
    marginTop: number;
    marginRight: number;
    marginBottom: number;
    marginLeft: number;
  };
}

export type CalculatorType = 'markdown-document';

// Generic calculator persistence hook
export function useCalculatorPersistence<T extends BaseCalculatorData>(
  calculatorType: CalculatorType,
  initialData: Omit<T, 'lastUpdated' | 'version'>
) {
  const storageKey = `calculator-${calculatorType}`;

  // Default data with metadata
  const defaultData: T = {
    ...initialData,
    lastUpdated: new Date().toISOString(),
    version: '1.0.0',
  } as T;

  const [data, setData, clearData] = useLocalStorage(storageKey, defaultData);

  // Auto-save function with debouncing
  const saveData = useCallback(
    (newData: Partial<Omit<T, 'lastUpdated' | 'version'>>) => {
      const updatedData: T = {
        ...data,
        ...newData,
        lastUpdated: new Date().toISOString(),
        version: '1.0.0',
      } as T;

      setData(updatedData);
    },
    [data, setData]
  );

  // Load data on mount (already handled by useLocalStorage)
  const loadData = useCallback(() => {
    return data;
  }, [data]);

  // Clear all data
  const clearAllData = useCallback(() => {
    clearData();
  }, [clearData]);

  // Check if data exists
  const hasData = useCallback(() => {
    return data !== defaultData;
  }, [data, defaultData]);

  // Get last updated timestamp
  const getLastUpdated = useCallback(() => {
    return data?.lastUpdated ? new Date(data.lastUpdated) : null;
  }, [data]);

  return {
    data,
    saveData,
    loadData,
    clearAllData,
    hasData,
    getLastUpdated,
  };
}

export function useMarkdownDocumentPersistence() {
  return useCalculatorPersistence<MarkdownDocumentData>('markdown-document', {
    content: '',
    template: 'professional',
    settings: {
      fontSize: 12,
      lineHeight: 1.6,
      includePageNumbers: true,
      includeHeader: false,
      includeFooter: false,
      headerText: '',
      footerText: '',
      pageSize: 'a4',
      marginTop: 25,
      marginRight: 25,
      marginBottom: 25,
      marginLeft: 25,
    },
  });
}
