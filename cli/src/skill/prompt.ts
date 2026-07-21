import type { AgentEntry } from './registry.js';
import type { SkillMode } from './plan.js';
import { groupByFamily, type CatalogSkill } from './catalog.js';

/**
 * The interactive surface, injected so `run` is tested with a scripted fake and
 * never blocks on a TTY. The real implementation (`promptsPicker`) is built on
 * the `prompts` library, lazy-loaded so non-interactive runs (`-y` / flags)
 * never pull it in.
 */
export interface Picker {
  /** Multi-select over the catalog, grouped by family, all pre-selected. Null = cancelled. */
  selectSkills(catalog: CatalogSkill[]): Promise<CatalogSkill[] | null>;
  /** Multi-select over all agents (detected ones pre-checked). Null = cancelled. */
  selectAgents(detected: AgentEntry[], all: AgentEntry[]): Promise<AgentEntry[] | null>;
  /** Choose copy vs shared-symlink. Null = cancelled. */
  selectMode(initial: SkillMode): Promise<SkillMode | null>;
  /** Final go/no-go after the plan is shown. */
  confirm(message: string): Promise<boolean>;
}

const FAMILY_LABEL: Record<string, string> = {
  providers: 'Providers',
  composition: 'Composition',
  applications: 'Applications',
};

export function promptsPicker(): Picker {
  return {
    async selectSkills(catalog) {
      const { default: prompts } = await import('prompts');
      // A grouped multiselect: a disabled heading per family, then its skills,
      // everything pre-selected. `prompts` has no native grouping, so headings
      // are rendered as disabled, unselected choices.
      const choices: { title: string; value: string; selected?: boolean; disabled?: boolean }[] = [];
      for (const group of groupByFamily(catalog)) {
        choices.push({
          title: `[ ${FAMILY_LABEL[group.family] ?? group.family} ]`,
          value: `__family__:${group.family}`,
          disabled: true,
        });
        for (const s of group.skills) {
          choices.push({ title: s.name, value: s.name, selected: true });
        }
      }
      const res = (await prompts({
        type: 'multiselect',
        name: 'skills',
        message: 'Which AI Stacks skills to install',
        instructions: false,
        hint: '- space to toggle, enter to confirm',
        choices,
      })) as { skills?: string[] };
      if (!res.skills) return null;
      const picked = new Set(res.skills.filter((v) => !v.startsWith('__family__:')));
      return catalog.filter((s) => picked.has(s.name));
    },
    async selectAgents(detected, all) {
      const { default: prompts } = await import('prompts');
      const detectedNames = new Set(detected.map((a) => a.name));
      const res = (await prompts({
        type: 'multiselect',
        name: 'agents',
        message: 'Install the skills for',
        instructions: false,
        hint: '- space to toggle, enter to confirm',
        choices: all.map((a) => ({
          title: a.label,
          value: a.name,
          selected: detectedNames.has(a.name),
        })),
      })) as { agents?: string[] };
      if (!res.agents) return null;
      return all.filter((a) => res.agents!.includes(a.name));
    },
    async selectMode(initial) {
      const { default: prompts } = await import('prompts');
      const res = (await prompts({
        type: 'select',
        name: 'mode',
        message: 'How should they be installed',
        initial: initial === 'link' ? 1 : 0,
        choices: [
          { title: 'A copy in each agent directory', value: 'copy' },
          { title: 'One shared copy, symlinked from each agent (.agents/skills)', value: 'link' },
        ],
      })) as { mode?: SkillMode };
      return res.mode ?? null;
    },
    async confirm(message) {
      const { default: prompts } = await import('prompts');
      const res = (await prompts({
        type: 'confirm',
        name: 'ok',
        message,
        initial: true,
      })) as { ok?: boolean };
      return res.ok === true;
    },
  };
}
