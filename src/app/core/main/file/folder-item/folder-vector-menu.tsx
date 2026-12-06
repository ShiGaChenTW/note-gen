import { ContextMenuCheckboxItem, ContextMenuItem } from "@/components/ui/enhanced-context-menu";
import { useTranslations } from "next-intl";
import { Trash2, RefreshCw, Loader2 } from "lucide-react";
import { toast } from "@/hooks/use-toast";
import { useEffect, useState } from "react";
import useArticleStore, { DirTree } from "@/stores/article";
import { computedParentPath } from "@/lib/path";
import { collectMarkdownFiles } from "@/lib/files";
import { calculateFolderVectors } from "@/lib/folder-vector";
import { WikiMenuItems } from '@/components/wiki/wiki-menu-items'
import useRagSettingsStore from "@/stores/ragSettings";
import { isExcludedPathListed, isPathExcludedFromSemanticSearch, toggleExcludedPath } from "@/lib/rag-retrieval-policy";

interface FolderVectorMenuProps {
  item: DirTree;
}

export function FolderVectorMenu({ item }: FolderVectorMenuProps) {
  const t = useTranslations('article.file');
  const { loadFileTree, checkFileVectorIndexed, clearFileVector, setVectorCalcStatus } = useArticleStore();
  const path = computedParentPath(item);

  const [isCalculating, setIsCalculating] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  // Fork（almanac ALMNC-111.10）：資料夾排除語意檢索沿用 ragExcludedPaths（設定頁的「排除路徑」）。
  const excludedPaths = useRagSettingsStore(state => state.excludedPaths);
  const [isTogglingExclusion, setIsTogglingExclusion] = useState(false);
  const semanticExcluded = isPathExcludedFromSemanticSearch(path, excludedPaths);
  // 被父資料夾或其他規則排除時，這裡無法單獨取消，只顯示狀態。
  const exclusionInherited = semanticExcluded && !isExcludedPathListed(path, excludedPaths);

  useEffect(() => {
    void useRagSettingsStore.getState().initSettings();
  }, []);

  // 批量计算文件夹中的向量
  async function handleBatchCalculate() {
    if (isCalculating) return;

    // 检查是否真的是目录（防止误将文件当作目录处理）
    if (!item.isDirectory) {
      toast({
        title: '不是目录',
        description: '只能对目录进行批量向量计算',
        variant: 'destructive'
      });
      return;
    }

    setIsCalculating(true);
    setVectorCalcStatus(path, 'calculating');

    try {
      const markdownFiles = await collectMarkdownFiles(path);

      if (markdownFiles.length === 0) {
        toast({
          title: t('context.noMarkdownFiles'),
          variant: 'destructive'
        });
        setIsCalculating(false);
        setVectorCalcStatus(path, 'idle');
        return;
      }

      const result = await calculateFolderVectors({
        folderPath: path,
        // processMarkdownFile 会用内容哈希跳过未变化文件；这里检查全部文件，
        // 避免已有索引的文件在外部修改后一直保留旧内容。
        mode: 'recalculate',
        checkFileVectorIndexed,
        setVectorCalcStatus,
      });

      if (!result.semanticSearchEnabled) {
        toast({ title: t('context.calculateVectors'), description: t('folderView.ragGlobalDisabled') });
        setVectorCalcStatus(path, 'idle');
        return;
      }

      if (!result.embeddingModelAvailable) {
        toast({
          title: '向量处理',
          description: '未配置嵌入模型或模型不可用，请在AI设置中配置嵌入模型',
          variant: 'destructive'
        });
        setVectorCalcStatus(path, 'idle');
        return;
      }

      const successCount = result.success + result.skipped;
      const failedCount = result.failed;

      if (failedCount === 0) {
        toast({
          title: t('context.batchCalcSuccess', { count: successCount }),
        });
      } else {
        toast({
          title: t('context.batchCalcPartial', { success: successCount, failed: failedCount }),
          variant: failedCount === result.total ? 'destructive' : 'default'
        });
      }

      // 刷新向量索引状态 - 检查所有文件的向量状态
      for (const file of markdownFiles) {
        await checkFileVectorIndexed(file.path);
      }

      // 设置文件夹为完成状态
      setVectorCalcStatus(path, 'completed');
      loadFileTree();
    } catch (error) {
      console.error('批量计算向量失败:', error);
      toast({
        title: t('context.batchCalcFailed'),
        variant: 'destructive'
      });
      setVectorCalcStatus(path, 'idle');
    } finally {
      setIsCalculating(false);
    }
  }

  // 批量删除文件夹中的向量
  async function handleBatchDelete() {
    if (isDeleting) return;

    try {
      const markdownFiles = await collectMarkdownFiles(path);

      if (markdownFiles.length === 0) {
        toast({
          title: t('context.noMarkdownFiles'),
          variant: 'destructive'
        });
        return;
      }

      const { ask } = await import('@tauri-apps/plugin-dialog');
      const confirmed = await ask(
        t('context.confirmDeleteVectors', { count: markdownFiles.length }),
        {
          title: t('context.deleteVectors'),
          kind: 'warning',
        }
      );

      if (!confirmed) return;

      setIsDeleting(true);

      let successCount = 0;
      let failedCount = 0;

      for (const file of markdownFiles) {
        try {
          await clearFileVector(file.path);
          successCount++;
        } catch (error) {
          console.error(`删除文件 ${file.name} 向量失败:`, error);
          failedCount++;
        }
      }

      if (failedCount === 0) {
        toast({
          title: t('context.batchDeleteSuccess', { count: successCount }),
        });
      } else {
        toast({
          title: t('context.batchDeletePartial', { success: successCount, failed: failedCount }),
          variant: failedCount === markdownFiles.length ? 'destructive' : 'default'
        });
      }

      loadFileTree();
    } catch (error) {
      console.error('批量删除向量失败:', error);
      toast({
        title: t('context.batchDeleteFailed'),
        variant: 'destructive'
      });
    } finally {
      setIsDeleting(false);
    }
  }

  // Fork（almanac ALMNC-111.10）：切成排除時刪掉資料夾既有向量；取消排除時沿用批量計算重新計算。
  async function handleToggleSemanticExclusion(exclude: boolean) {
    if (isTogglingExclusion || !path || !item.isDirectory) return;
    setIsTogglingExclusion(true);
    try {
      const ragSettings = useRagSettingsStore.getState();
      await ragSettings.initSettings();
      const current = useRagSettingsStore.getState().excludedPaths;
      await ragSettings.updateSetting('excludedPaths', toggleExcludedPath(current, path, exclude));

      if (exclude) {
        const markdownFiles = await collectMarkdownFiles(path);
        for (const file of markdownFiles) {
          try {
            await clearFileVector(file.path);
          } catch (error) {
            console.error(`删除文件 ${file.name} 向量失败:`, error);
          }
        }
        toast({ title: t('context.semanticExcludedToast') });
        loadFileTree();
      } else {
        toast({ title: t('context.semanticIncludedToast') });
        await handleBatchCalculate();
      }
    } catch (error) {
      console.error('切换语意检索排除失败:', error);
      toast({ title: t('context.settingFailed'), variant: 'destructive' });
    } finally {
      setIsTogglingExclusion(false);
    }
  }

  return (
    <>
      <WikiMenuItems kind="article-folder" id={path} label={path || item.name} />
      <ContextMenuItem
        inset
        disabled={isCalculating}
        onClick={handleBatchCalculate}
        menuType="file"
      >
        {isCalculating ? (
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        ) : (
          <RefreshCw className="mr-2 h-4 w-4" />
        )}
        {t('context.calculateVectors')}
      </ContextMenuItem>

      <ContextMenuItem
        inset
        disabled={isDeleting}
        className="text-red-600"
        onClick={handleBatchDelete}
        menuType="file"
      >
        {isDeleting ? (
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        ) : (
          <Trash2 className="mr-2 h-4 w-4" />
        )}
        {t('context.deleteVectors')}
      </ContextMenuItem>

      {path ? (
        <ContextMenuCheckboxItem
          checked={semanticExcluded}
          disabled={isTogglingExclusion || exclusionInherited}
          onCheckedChange={checked => void handleToggleSemanticExclusion(checked === true)}
          menuType="file"
        >
          <span className="flex flex-col">
            <span>{t('context.excludeFromSemanticSearch')}</span>
            <span className="text-xs text-muted-foreground">
              {exclusionInherited ? t('context.excludeFromSemanticSearchInherited') : t('context.excludeFromSemanticSearchDesc')}
            </span>
          </span>
        </ContextMenuCheckboxItem>
      ) : null}
    </>
  );
}
