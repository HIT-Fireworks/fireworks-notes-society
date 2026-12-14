import { toRaw } from "vue";
import type { CourseCatalogCourse } from "./course-catalog";
import type { CourseCatalogDirectory } from "./course-catalog-delivery";
import type { MaterialTitleGroup } from "./material-title-index";
import { createSearchEngine, type CourseSearchEngine, type SearchOptions } from "./search/search-engine";

type Directory = Pick<CourseCatalogDirectory, "courses" | "filterRows" | "materialTitleFile">;
const indexes = new WeakMap<Directory, CourseSearchEngine<CourseCatalogCourse>>();
const suggestions = new WeakMap<Directory, Promise<CourseSearchEngine<CourseCatalogCourse>>>();

function withContexts(catalog: Directory, course: CourseCatalogCourse) {
  return {
    ...course,
    contexts: catalog.filterRows[course.code]?.map(([offering, school, term, nature, method, credit]) => ({
      offeringCollege: course.offeringColleges[offering], school: course.schools[school], term: course.terms[term],
      courseNature: nature || undefined, assessmentMethod: method || undefined, credit: credit ?? undefined,
    })),
  };
}

export function searchCourses(directory: Directory, query: string, options: SearchOptions = {}) {
  const catalog = toRaw(directory);
  if (!query.trim() && !options.offeringCollege && !options.school && !options.term &&
    !options.courseNature && !options.assessmentMethod && options.credit === undefined &&
    (!options.material || options.material === "all") && (!options.sort || options.sort === "relevance")) {
    return options.limit === undefined ? catalog.courses : catalog.courses.slice(0, options.limit);
  }
  let index = indexes.get(catalog);
  if (!index) {
    index = createSearchEngine(catalog.courses.map(course => withContexts(catalog, course)));
    indexes.set(catalog, index);
  }
  return index.search(query, options);
}

async function loadTitles(catalog: Directory, file: string) {
  if (!/^\/course-titles\/[a-f0-9]{64}\.json$/.test(file)) throw new Error("资料标题索引地址无效");
  const response = await fetch(file);
  if (!response.ok) throw new Error(`资料标题索引读取失败：${response.status}`);
  const groups: MaterialTitleGroup[] = await response.json();
  const evidence = new Map(groups.map(group => [group[0], group]));
  return createSearchEngine(catalog.courses.flatMap(course => {
    const group = evidence.get(course.code);
    if (!group || !course.hasMaterial || course.repoId !== group[1]) return [];
    const [, repoId, commit, paths] = group;
    return [{
      ...withContexts(catalog, course),
      relatedTitles: paths.map(title => ({
        title, kind: "material" as const,
        source: `https://github.com/HIT-Fireworks/${repoId}/blob/${commit}/${title.split("/").map(encodeURIComponent).join("/")}`,
      })),
    }];
  }));
}

/** Called only for a nonempty course query with no direct results. */
export async function suggestRelated(directory: Directory, query: string, options: SearchOptions = {}) {
  const catalog = toRaw(directory);
  if (!catalog.materialTitleFile || !query.trim() || options.limit === 0) return [];
  let index = suggestions.get(catalog);
  if (!index) {
    index = loadTitles(catalog, catalog.materialTitleFile).catch(error => {
      suggestions.delete(catalog);
      throw error;
    });
    suggestions.set(catalog, index);
  }
  return (await index).suggestRelated(query, { limit: 6, ...options });
}
