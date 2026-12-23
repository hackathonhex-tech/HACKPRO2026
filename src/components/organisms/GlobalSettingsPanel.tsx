import React, { useEffect, useRef, useState } from 'react';
import { UploadCloud, Download, RotateCcw, Presentation } from 'lucide-react';

interface PptTemplateMeta {
  filename: string;
  sizeBytes: number;
  isCustom: boolean;
  updatedAt: string | null;
}

interface GlobalSettingsPanelProps {
  isPublicLeaderboardVisible: boolean;
  onTogglePublicLeaderboard: () => void;
  isTeamLeaderboardVisible: boolean;
  onToggleTeamLeaderboard: () => void;
  hideTeamDetailsOnLeaderboard: boolean;
  onToggleHideTeamDetails: () => void;
  isRegistrationOpen: boolean;
  onToggleRegistration: () => void;
  isPptTemplateVisible: boolean;
  onTogglePptTemplate: () => void;
  pptTemplateMeta: PptTemplateMeta;
  isUploadingPpt: boolean;
  onUploadPptTemplate: (file: File) => Promise<boolean>;
  onResetPptTemplate: () => void;
  minTeamSize: number;
  maxTeamSize: number;
  onSaveTeamSizeRange: (minSize: number, maxSize: number) => void;
  leaderboardFilters: { round: boolean; judge: boolean; problemStatement: boolean };
  onToggleLeaderboardFilter: (filterName: keyof GlobalSettingsPanelProps['leaderboardFilters']) => void;
}

const MAX_PPT_SIZE_BYTES = 4 * 1024 * 1024; // Strictly < 4 MB

export const GlobalSettingsPanel: React.FC<GlobalSettingsPanelProps> = ({ 
  isPublicLeaderboardVisible, 
  onTogglePublicLeaderboard,
  isTeamLeaderboardVisible,
  onToggleTeamLeaderboard,
  hideTeamDetailsOnLeaderboard,
  onToggleHideTeamDetails,
  isRegistrationOpen,
  onToggleRegistration,
  isPptTemplateVisible,
  onTogglePptTemplate,
  pptTemplateMeta,
  isUploadingPpt,
  onUploadPptTemplate,
  onResetPptTemplate,
  minTeamSize,
  maxTeamSize,
  onSaveTeamSizeRange,
  leaderboardFilters,
  onToggleLeaderboardFilter
}) => {
  const [localMinTeamSize, setLocalMinTeamSize] = useState(minTeamSize.toString());
  const [localMaxTeamSize, setLocalMaxTeamSize] = useState(maxTeamSize.toString());
  const pptInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setLocalMinTeamSize(minTeamSize.toString());
  }, [minTeamSize]);

  useEffect(() => {
    setLocalMaxTeamSize(maxTeamSize.toString());
  }, [maxTeamSize]);

  const handlePptFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const lower = file.name.toLowerCase();
    if (!lower.endsWith('.ppt') && !lower.endsWith('.pptx')) {
      alert('Please select a valid .ppt or .pptx PowerPoint file.');
      e.target.value = '';
      return;
    }

    if (file.size >= MAX_PPT_SIZE_BYTES) {
      alert('File is too large. Please upload a PPT template smaller than 4 MB.');
      e.target.value = '';
      return;
    }

    await onUploadPptTemplate(file);
    e.target.value = '';
  };

  const formatBytes = (bytes: number) => {
    if (!bytes) return 'Bundled default';
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  const handleSaveTeamSize = () => {
    const minVal = parseInt(localMinTeamSize, 10);
    const maxVal = parseInt(localMaxTeamSize, 10);
    if (isNaN(minVal) || isNaN(maxVal) || minVal < 1 || maxVal < 1 || minVal > 20 || maxVal > 20) {
      alert('Team member limits must be between 1 and 20.');
      return;
    }
    if (minVal > maxVal) {
      alert('Minimum team members cannot be greater than maximum team members.');
      return;
    }
    onSaveTeamSizeRange(minVal, maxVal);
  };

  const parsedMin = parseInt(localMinTeamSize, 10);
  const parsedMax = parseInt(localMaxTeamSize, 10);
  const isTeamSizeUnchanged = parsedMin === minTeamSize && parsedMax === maxTeamSize;
  const isTeamSizeInvalid = isNaN(parsedMin) || isNaN(parsedMax) || parsedMin < 1 || parsedMax < 1 || parsedMin > 20 || parsedMax > 20 || parsedMin > parsedMax;

  return (
    <div className="mb-8 bg-white dark:bg-slate-800 rounded-2xl shadow-sm border border-slate-100 dark:border-slate-700/50 p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
      <div className="flex-1">
        <h3 className="text-lg font-bold text-slate-900 dark:text-white mb-2">Global Settings</h3>
        
        <div className="flex items-center justify-between py-2 border-b border-slate-100 dark:border-slate-700/50">
          <div>
            <p className="text-sm font-bold text-slate-800 dark:text-slate-200">Public Leaderboard Visibility</p>
            <p className="text-xs text-slate-500 mt-1">When turned off, guests and public cannot view the leaderboard.</p>
          </div>
          <label className="flex items-center space-x-3 cursor-pointer ml-4">
            <div className="relative">
              <input 
                type="checkbox" 
                checked={isPublicLeaderboardVisible} 
                onChange={onTogglePublicLeaderboard} 
                className="peer sr-only" 
              />
              <div className="w-14 h-8 bg-slate-200 peer-focus:outline-none rounded-full peer dark:bg-slate-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-7 after:w-7 after:transition-all dark:border-gray-600 peer-checked:bg-indigo-500"></div>
            </div>
            <span className="font-bold text-slate-700 dark:text-slate-300 w-16">
              {isPublicLeaderboardVisible ? 'Visible' : 'Hidden'}
            </span>
          </label>
        </div>

        <div className="flex items-center justify-between py-2 border-b border-slate-100 dark:border-slate-700/50">
          <div>
            <p className="text-sm font-bold text-slate-800 dark:text-slate-200">Team Portal Leaderboard Visibility</p>
            <p className="text-xs text-slate-500 mt-1">When turned off, logged-in hackers cannot view the leaderboard.</p>
          </div>
          <label className="flex items-center space-x-3 cursor-pointer ml-4">
            <div className="relative">
              <input 
                type="checkbox" 
                checked={isTeamLeaderboardVisible} 
                onChange={onToggleTeamLeaderboard} 
                className="peer sr-only" 
              />
              <div className="w-14 h-8 bg-slate-200 peer-focus:outline-none rounded-full peer dark:bg-slate-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-7 after:w-7 after:transition-all dark:border-gray-600 peer-checked:bg-indigo-500"></div>
            </div>
            <span className="font-bold text-slate-700 dark:text-slate-300 w-16">
              {isTeamLeaderboardVisible ? 'Visible' : 'Hidden'}
            </span>
          </label>
        </div>

        <div className="flex items-center justify-between py-2 border-b border-slate-100 dark:border-slate-700/50">
          <div>
            <p className="text-sm font-bold text-slate-800 dark:text-slate-200">Anonymous Leaderboard (Hide Team Details)</p>
            <p className="text-xs text-slate-500 mt-1">If enabled, public and teams only see scores. (Admins/Judges still see full details).</p>
          </div>
          <label className="flex items-center space-x-3 cursor-pointer ml-4">
            <div className="relative">
              <input 
                type="checkbox" 
                checked={hideTeamDetailsOnLeaderboard} 
                onChange={onToggleHideTeamDetails} 
                className="peer sr-only" 
              />
              <div className="w-14 h-8 bg-slate-200 peer-focus:outline-none rounded-full peer dark:bg-slate-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-7 after:w-7 after:transition-all dark:border-gray-600 peer-checked:bg-amber-500"></div>
            </div>
            <span className="font-bold text-slate-700 dark:text-slate-300 w-16">
              {hideTeamDetailsOnLeaderboard ? 'Hidden' : 'Shown'}
            </span>
          </label>
        </div>

        <div className="flex items-center justify-between py-3 border-b border-slate-100 dark:border-slate-700/50">
          <div>
            <p className="text-sm font-bold text-slate-800 dark:text-slate-200">Registration Status</p>
            <p className="text-xs text-slate-500 mt-1">Open or close public team registration.</p>
          </div>
          <label className="flex items-center space-x-3 cursor-pointer ml-4">
            <div className="relative">
              <input 
                type="checkbox" 
                checked={isRegistrationOpen} 
                onChange={onToggleRegistration} 
                className="peer sr-only" 
              />
              <div className="w-14 h-8 bg-slate-200 peer-focus:outline-none rounded-full peer dark:bg-slate-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-7 after:w-7 after:transition-all dark:border-gray-600 peer-checked:bg-emerald-500"></div>
            </div>
            <span className="font-bold text-slate-700 dark:text-slate-300 w-16">
              {isRegistrationOpen ? 'Open' : 'Closed'}
            </span>
          </label>
        </div>

        <div className="py-3 border-b border-slate-100 dark:border-slate-700/50 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-bold text-slate-800 dark:text-slate-200">Official PPT Template Visibility</p>
              <p className="text-xs text-slate-500 mt-1">Show or hide the official presentation template card and download link for students.</p>
            </div>
            <label className="flex items-center space-x-3 cursor-pointer ml-4">
              <div className="relative">
                <input
                  type="checkbox"
                  checked={isPptTemplateVisible}
                  onChange={onTogglePptTemplate}
                  className="peer sr-only"
                />
                <div className="w-14 h-8 bg-slate-200 peer-focus:outline-none rounded-full peer dark:bg-slate-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-7 after:w-7 after:transition-all dark:border-gray-600 peer-checked:bg-indigo-500"></div>
              </div>
              <span className="font-bold text-slate-700 dark:text-slate-300 w-16">
                {isPptTemplateVisible ? 'Shown' : 'Hidden'}
              </span>
            </label>
          </div>

          <div className="bg-slate-50 dark:bg-slate-900/50 border border-slate-200/80 dark:border-slate-700/60 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3 min-w-0">
              <div className="p-2.5 bg-amber-100 dark:bg-amber-900/30 text-amber-600 dark:text-amber-400 rounded-lg shrink-0">
                <Presentation className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Active Student Template (.ppt / .pptx &lt; 4 MB)
                </p>
                <p className="text-sm font-bold text-slate-800 dark:text-slate-200 truncate mt-0.5" title={pptTemplateMeta.filename}>
                  {pptTemplateMeta.filename}
                </p>
                <p className="text-xs text-slate-500 mt-0.5">
                  {pptTemplateMeta.isCustom ? `Custom upload • ${formatBytes(pptTemplateMeta.sizeBytes)}` : 'Default bundled template'}
                  {pptTemplateMeta.updatedAt ? ` • Updated ${new Date(pptTemplateMeta.updatedAt).toLocaleString()}` : ''}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <input
                ref={pptInputRef}
                type="file"
                accept=".ppt,.pptx,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation"
                onChange={handlePptFileChange}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => pptInputRef.current?.click()}
                disabled={isUploadingPpt}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition-colors disabled:opacity-50 cursor-pointer"
              >
                <UploadCloud className="w-3.5 h-3.5" />
                <span>{isUploadingPpt ? 'Uploading...' : 'Upload / Update PPT'}</span>
              </button>
              <a
                href={`/api/templates/ppt?v=${pptTemplateMeta.updatedAt ? new Date(pptTemplateMeta.updatedAt).getTime() : 'default'}`}
                download={pptTemplateMeta.filename}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-bold transition-colors"
                title="Download active PPT template"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download</span>
              </a>
              {pptTemplateMeta.isCustom && (
                <button
                  type="button"
                  onClick={onResetPptTemplate}
                  disabled={isUploadingPpt}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-rose-50 dark:bg-rose-900/20 border border-rose-200 dark:border-rose-800/40 text-rose-600 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-900/30 text-xs font-bold transition-colors disabled:opacity-50 cursor-pointer"
                  title="Revert to default template"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset</span>
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 py-3">
          <div className="mr-4">
            <p className="text-sm font-bold text-slate-800 dark:text-slate-200">Team Size Limits (Min &amp; Max Members)</p>
            <p className="text-xs text-slate-500 mt-1">
              Includes the Team Lead. Set both to the same number (e.g., Min 4, Max 4) to require an exact team size.
            </p>
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <div className="flex flex-col">
              <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                Min Members
              </label>
              <input 
                type="number" 
                min="1"
                max="20"
                value={localMinTeamSize}
                onChange={(e) => setLocalMinTeamSize(e.target.value)}
                className="w-20 px-3 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500 text-center font-bold"
              />
            </div>
            <div className="flex flex-col">
              <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                Max Members
              </label>
              <input 
                type="number" 
                min="1"
                max="20"
                value={localMaxTeamSize}
                onChange={(e) => setLocalMaxTeamSize(e.target.value)}
                className="w-20 px-3 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500 text-center font-bold"
              />
            </div>
            <button 
              onClick={handleSaveTeamSize}
              disabled={isTeamSizeUnchanged || isTeamSizeInvalid}
              className="px-4 py-1.5 h-[38px] bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-500/20 rounded-lg text-sm font-bold hover:bg-indigo-100 dark:hover:bg-indigo-500/20 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Save
            </button>
          </div>
        </div>

        <div className="mt-6 pt-4 border-t border-slate-100 dark:border-slate-700/50">
          <h4 className="text-md font-bold text-slate-900 dark:text-white mb-4">Leaderboard Filters</h4>
          
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-bold text-slate-800 dark:text-slate-200">Round Filter</p>
                <p className="text-xs text-slate-500">Allow users to filter leaderboard by round.</p>
              </div>
              <label className="flex items-center space-x-3 cursor-pointer ml-4">
                <div className="relative">
                  <input type="checkbox" checked={leaderboardFilters.round} onChange={() => onToggleLeaderboardFilter('round')} className="peer sr-only" />
                  <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer dark:bg-slate-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all dark:border-gray-600 peer-checked:bg-indigo-500"></div>
                </div>
              </label>
            </div>
            
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-bold text-slate-800 dark:text-slate-200">Judge Filter</p>
                <p className="text-xs text-slate-500">Allow users to filter leaderboard by judge.</p>
              </div>
              <label className="flex items-center space-x-3 cursor-pointer ml-4">
                <div className="relative">
                  <input type="checkbox" checked={leaderboardFilters.judge} onChange={() => onToggleLeaderboardFilter('judge')} className="peer sr-only" />
                  <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer dark:bg-slate-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all dark:border-gray-600 peer-checked:bg-indigo-500"></div>
                </div>
              </label>
            </div>
            
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-bold text-slate-800 dark:text-slate-200">Problem Statement Filter</p>
                <p className="text-xs text-slate-500">Allow users to filter leaderboard by problem statement.</p>
              </div>
              <label className="flex items-center space-x-3 cursor-pointer ml-4">
                <div className="relative">
                  <input type="checkbox" checked={leaderboardFilters.problemStatement} onChange={() => onToggleLeaderboardFilter('problemStatement')} className="peer sr-only" />
                  <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer dark:bg-slate-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all dark:border-gray-600 peer-checked:bg-indigo-500"></div>
                </div>
              </label>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
