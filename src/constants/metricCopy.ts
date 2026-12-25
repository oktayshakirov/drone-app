import { t, type TextKey } from "../i18n";
import { en } from "../i18n/texts/en";

export interface Info {
  title: string;
  body: string;
}

/** Title and explanation for a metric's info window; undefined when the metric has none. */
export function getInfo(metricKey: string): Info | undefined {
  const title = `metric.${metricKey}.title`;
  if (!(title in en)) return undefined;
  return {
    title: t(title as TextKey),
    body: t(`metric.${metricKey}.body` as TextKey),
  };
}
