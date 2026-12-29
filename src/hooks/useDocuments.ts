import { useCallback, useEffect, useState } from "react";
import type { PilotDocument } from "../types/documents";
import { t } from "../i18n";
import {
  createEmptyCustomDocument,
  deleteDocument,
  getAllDocuments,
  upsertDocument,
} from "../services/documents";

export function useDocuments() {
  const [documents, setDocuments] = useState<PilotDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setError(null);
      const all = await getAllDocuments();
      setDocuments(all);
    } catch {
      setError(t("documents.loadFailed"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const saveDocument = useCallback(
    /** False when it could not be saved, so the form can stay open. */
    async (
      document: Omit<PilotDocument, "createdAt" | "updatedAt">,
    ): Promise<boolean> => {
      setSaving(true);
      try {
        const updated = await upsertDocument(document);
        setDocuments(updated);
        setError(null);
        return true;
      } catch {
        setError(t("documents.saveFailed"));
        return false;
      } finally {
        setSaving(false);
      }
    },
    [],
  );

  const removeDocument = useCallback(async (id: string) => {
    setSaving(true);
    try {
      const updated = await deleteDocument(id);
      setDocuments(updated);
      setError(null);
    } catch {
      setError(t("documents.deleteFailed"));
    } finally {
      setSaving(false);
    }
  }, []);

  return {
    documents,
    loading,
    saving,
    error,
    load,
    saveDocument,
    removeDocument,
    createEmptyCustomDocument,
  };
}
