"use client";

import { useState, useEffect } from 'react';
import { TeamDashboardBoard } from '@/components/organisms/TeamDashboardBoard';
import { LoadingScreen } from '@/components/molecules/LoadingScreen';
import { meAction } from '@/server/actions/user.actions';
import { getTeamByUniqueIdAction } from '@/server/actions/team.actions';
import { getPublicSettingsAction } from '@/server/actions/settings.actions';

export default function TeamDashboard() {
  const [team, setTeam] = useState<any>(null);
  const [feedbacks, setFeedbacks] = useState<any[]>([]);
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [showPptTemplate, setShowPptTemplate] = useState(true);
  const [pptTemplateDownloadUrl, setPptTemplateDownloadUrl] = useState('/api/templates/ppt');
  const [pptTemplateFilename, setPptTemplateFilename] = useState('Hexaware_Mavericks_Hackathon_Template.pptx');
  const [loading, setLoading] = useState(true);

  const fetchTeamData = async () => {
    setLoading(true);
    const [authData, settingsRes] = await Promise.all([
      meAction(),
      getPublicSettingsAction()
    ]);

    if (settingsRes.success && (settingsRes as any).settings) {
      const s = (settingsRes as any).settings;
      setShowPptTemplate(s.isPptTemplateVisible ?? true);
      if (s.pptTemplateMeta) {
        const version = s.pptTemplateMeta.updatedAt
          ? new Date(s.pptTemplateMeta.updatedAt).getTime()
          : 'default';
        setPptTemplateDownloadUrl(`/api/templates/ppt?v=${version}`);
        if (s.pptTemplateMeta.filename) {
          setPptTemplateFilename(s.pptTemplateMeta.filename);
        }
      }
    }
    
    if (!authData.success) {
      setLoading(false);
      return;
    }

    if ((authData as any).user) {
      setCurrentUser((authData as any).user);
    }
    
    if ((authData as any).user?.uniqueId) {
      const data = await getTeamByUniqueIdAction((authData as any).user.uniqueId as string);
      if (data.success) {
        setTeam((data as any).team);
        // Feedbacks are populated in the new action if needed, but for now we expect them or default to []
        setFeedbacks((data as any).feedbacks || []);
      }
    }
    setLoading(false);
  };

  useEffect(() => {
    fetchTeamData();
  }, []);

  if (loading) {
    return <LoadingScreen variant="cyclic" />;
  }

  if (!team) {
    return <div className="text-center py-20 text-slate-500">Error loading team data.</div>;
  }

  return (
    <TeamDashboardBoard
      team={team}
      feedbacks={feedbacks}
      currentUser={currentUser}
      showPptTemplate={showPptTemplate}
      pptTemplateDownloadUrl={pptTemplateDownloadUrl}
      pptTemplateFilename={pptTemplateFilename}
    />
  );
}
