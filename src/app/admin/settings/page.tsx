"use client";

import { useState, useEffect } from 'react';
import { motion } from 'framer-motion';

import { GlobalSettingsPanel } from '@/components/organisms/GlobalSettingsPanel';
import { AdminTimerControls } from '@/components/organisms/AdminTimerControls';
import { LoadingScreen } from '@/components/molecules/LoadingScreen';
import { getAdminSettingsAction, updateAdminSettingsAction } from '@/server/actions/settings.actions';

export default function SettingsPage() {
  const [isPublicLeaderboardVisible, setIsPublicLeaderboardVisible] = useState(true);
  const [isTeamLeaderboardVisible, setIsTeamLeaderboardVisible] = useState(true);
  const [hideTeamDetailsOnLeaderboard, setHideTeamDetailsOnLeaderboard] = useState(false);
  const [isRegistrationOpen, setIsRegistrationOpen] = useState(true);
  const [isPptTemplateVisible, setIsPptTemplateVisible] = useState(true);
  const [pptTemplateMeta, setPptTemplateMeta] = useState<{
    filename: string;
    sizeBytes: number;
    isCustom: boolean;
    updatedAt: string | null;
  }>({
    filename: 'Hexaware_Mavericks_Hackathon_Template.pptx',
    sizeBytes: 0,
    isCustom: false,
    updatedAt: null
  });
  const [isUploadingPpt, setIsUploadingPpt] = useState(false);
  const [minTeamSize, setMinTeamSize] = useState(1);
  const [maxTeamSize, setMaxTeamSize] = useState(4);
  const [leaderboardFilters, setLeaderboardFilters] = useState({ round: false, judge: false, problemStatement: false });
  const [loading, setLoading] = useState(true);

  const fetchData = async () => {
    setLoading(true);
    const settingsData = await getAdminSettingsAction();
    
    if (!settingsData.success) {
      setLoading(false);
      return;
    }

    if ((settingsData as any).settings) {
      const s = (settingsData as any).settings;
      setIsPublicLeaderboardVisible(s.isPublicLeaderboardVisible ?? true);
      setIsTeamLeaderboardVisible(s.isTeamLeaderboardVisible ?? true);
      setHideTeamDetailsOnLeaderboard(s.hideTeamDetailsOnLeaderboard ?? false);
      setIsRegistrationOpen(s.isRegistrationOpen ?? true);
      setIsPptTemplateVisible(s.isPptTemplateVisible ?? true);
      if (s.pptTemplateMeta) {
        setPptTemplateMeta(s.pptTemplateMeta);
      }
      const maxVal = Math.max(1, s.maxTeamSize ?? 4);
      const minVal = Math.max(1, Math.min(s.minTeamSize ?? 1, maxVal));
      setMinTeamSize(minVal);
      setMaxTeamSize(maxVal);
      if (s.leaderboardFilters) {
        setLeaderboardFilters(s.leaderboardFilters);
      }
    }
    setLoading(false);
  };

  useEffect(() => {
    fetchData();
  }, []);

  const handleTogglePublicLeaderboard = async () => {
    const newValue = !isPublicLeaderboardVisible;
    setIsPublicLeaderboardVisible(newValue);
    const res = await updateAdminSettingsAction({ isPublicLeaderboardVisible: newValue });
    if (!res.success) {
      setIsPublicLeaderboardVisible(!newValue);
      alert('Failed to update public leaderboard visibility');
    }
  };

  const handleToggleTeamLeaderboard = async () => {
    const newValue = !isTeamLeaderboardVisible;
    setIsTeamLeaderboardVisible(newValue);
    const res = await updateAdminSettingsAction({ isTeamLeaderboardVisible: newValue });
    if (!res.success) {
      setIsTeamLeaderboardVisible(!newValue);
      alert('Failed to update team leaderboard visibility');
    }
  };

  const handleToggleHideTeamDetails = async () => {
    const newValue = !hideTeamDetailsOnLeaderboard;
    setHideTeamDetailsOnLeaderboard(newValue);
    const res = await updateAdminSettingsAction({ hideTeamDetailsOnLeaderboard: newValue });
    if (!res.success) {
      setHideTeamDetailsOnLeaderboard(!newValue);
      alert('Failed to update anonymous leaderboard setting');
    }
  };

  const handleToggleRegistration = async () => {
    const newValue = !isRegistrationOpen;
    setIsRegistrationOpen(newValue);
    const res = await updateAdminSettingsAction({ isRegistrationOpen: newValue });
    if (!res.success) {
      setIsRegistrationOpen(!newValue);
      alert('Failed to update registration status');
    }
  };

  const handleTogglePptTemplate = async () => {
    const newValue = !isPptTemplateVisible;
    setIsPptTemplateVisible(newValue);
    const res = await updateAdminSettingsAction({ isPptTemplateVisible: newValue });
    if (!res.success) {
      setIsPptTemplateVisible(!newValue);
      alert('Failed to update PPT template visibility');
    }
  };

  const handleUploadPptTemplate = async (file: File) => {
    setIsUploadingPpt(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await fetch('/api/admin/ppt-template', {
        method: 'POST',
        body: formData
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        alert(data.message || 'Failed to upload PPT template.');
        return false;
      }
      if (data.pptTemplateMeta) {
        setPptTemplateMeta(data.pptTemplateMeta);
      }
      alert('Official PPT template updated successfully!');
      return true;
    } catch (err) {
      console.error('PPT template upload error:', err);
      alert('Error uploading PPT template.');
      return false;
    } finally {
      setIsUploadingPpt(false);
    }
  };

  const handleResetPptTemplate = async () => {
    if (!confirm('Revert to the default bundled PPT template?')) return;
    setIsUploadingPpt(true);
    try {
      const res = await fetch('/api/admin/ppt-template', { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok || !data.success) {
        alert(data.message || 'Failed to reset PPT template.');
        return;
      }
      if (data.pptTemplateMeta) {
        setPptTemplateMeta(data.pptTemplateMeta);
      }
    } catch (err) {
      console.error('PPT template reset error:', err);
      alert('Error resetting PPT template.');
    } finally {
      setIsUploadingPpt(false);
    }
  };

  const handleSaveTeamSizeRange = async (newMin: number, newMax: number) => {
    const oldMin = minTeamSize;
    const oldMax = maxTeamSize;
    setMinTeamSize(newMin);
    setMaxTeamSize(newMax);
    const res = await updateAdminSettingsAction({ minTeamSize: newMin, maxTeamSize: newMax });
    if (!res.success) {
      setMinTeamSize(oldMin);
      setMaxTeamSize(oldMax);
      alert((res as any).message || 'Failed to update team size limits');
    } else {
      alert('Team size limits updated successfully!');
    }
  };

  const handleToggleLeaderboardFilter = async (filterName: keyof typeof leaderboardFilters) => {
    const newFilters = { ...leaderboardFilters, [filterName]: !leaderboardFilters[filterName] };
    setLeaderboardFilters(newFilters);
    const res = await updateAdminSettingsAction({ leaderboardFilters: newFilters });
    if (!res.success) {
      setLeaderboardFilters(leaderboardFilters);
      alert('Failed to update filter settings');
    }
  };

  if (loading) {
    return <LoadingScreen variant="form" />;
  }

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="pb-10">
      <div className="mb-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-3xl font-extrabold text-slate-900 dark:text-white">Global Settings</h2>
          <p className="text-slate-500 mt-1">Manage platform-wide configurations and rules.</p>
        </div>
      </div>
      
      <GlobalSettingsPanel 
        isPublicLeaderboardVisible={isPublicLeaderboardVisible} 
        onTogglePublicLeaderboard={handleTogglePublicLeaderboard}
        isTeamLeaderboardVisible={isTeamLeaderboardVisible}
        onToggleTeamLeaderboard={handleToggleTeamLeaderboard}
        hideTeamDetailsOnLeaderboard={hideTeamDetailsOnLeaderboard}
        onToggleHideTeamDetails={handleToggleHideTeamDetails}
        isRegistrationOpen={isRegistrationOpen}
        onToggleRegistration={handleToggleRegistration}
        isPptTemplateVisible={isPptTemplateVisible}
        onTogglePptTemplate={handleTogglePptTemplate}
        pptTemplateMeta={pptTemplateMeta}
        isUploadingPpt={isUploadingPpt}
        onUploadPptTemplate={handleUploadPptTemplate}
        onResetPptTemplate={handleResetPptTemplate}
        minTeamSize={minTeamSize}
        maxTeamSize={maxTeamSize}
        onSaveTeamSizeRange={handleSaveTeamSizeRange}
        leaderboardFilters={leaderboardFilters}
        onToggleLeaderboardFilter={handleToggleLeaderboardFilter}
      />

      <div className="mt-12 border-t border-slate-200 dark:border-slate-800 pt-12">
        <AdminTimerControls />
      </div>
    </motion.div>
  );
}
