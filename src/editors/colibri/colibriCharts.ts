import type * as echarts from "echarts";
import type { ThemeMode } from "../../lib/types";
import { formatBiValue, type AggregatedVisualData } from "./colibriEngine";
import type { BiVisual } from "./colibriTypes";

export function buildColibriEChartOption(
  visual: BiVisual,
  agg: AggregatedVisualData,
  palette: string[],
  theme: ThemeMode,
): echarts.EChartsOption {
  const isDark = theme === "nocturne";
  const textColor = isDark ? "#F2F5FA" : "#14171F";
  const mutedColor = isDark ? "#93A1BA" : "#556075";
  const gridLineColor = isDark ? "rgba(255,255,255,0.08)" : "rgba(20,23,31,0.09)";
  const tooltipBg = isDark ? "#1C222F" : "#FDFCFA";
  const tooltipBorder = isDark ? "rgba(255,255,255,0.22)" : "rgba(20,23,31,0.22)";

  const baseAnim: Pick<echarts.EChartsOption, "animationDuration" | "animationDurationUpdate" | "animationEasing"> = {
    animationDuration: 190,
    animationDurationUpdate: 160,
    animationEasing: "cubicOut",
  };

  if (visual.kind === "scatter") {
    const ptColor = visual.accentColor || palette[0] || "#9D4EDD";
    return {
      ...baseAnim,
      color: palette,
      tooltip: {
        trigger: "item",
        backgroundColor: tooltipBg,
        borderColor: tooltipBorder,
        textStyle: { color: textColor, fontFamily: "Plus Jakarta Sans, sans-serif", fontSize: 12 },
        formatter: (params: unknown) => {
          const p = params as { data?: { name?: string; value?: [number, number] } };
          const [xv, yv] = p.data?.value ?? [0, 0];
          return `<strong>${p.data?.name ?? "Registro"}</strong><br/>${visual.categoryCol ?? "X"}: <span style="font-family:JetBrains Mono">${xv}</span><br/>${visual.valueCol ?? "Y"}: <span style="font-family:JetBrains Mono">${formatBiValue(yv, visual.format)}</span>`;
        },
      },
      grid: { left: 54, right: 18, top: 18, bottom: 30, containLabel: true },
      xAxis: {
        type: "value",
        name: visual.categoryCol ?? "X",
        nameTextStyle: { color: mutedColor, fontSize: 10 },
        axisLabel: { color: mutedColor, fontSize: 10.5, fontFamily: "JetBrains Mono, monospace" },
        splitLine: { lineStyle: { color: gridLineColor, type: "dashed" } },
      },
      yAxis: {
        type: "value",
        axisLabel: {
          color: mutedColor,
          fontSize: 10.5,
          fontFamily: "JetBrains Mono, monospace",
          formatter: (v: number) => formatBiValue(v, visual.format === "currency" ? "compact" : visual.format),
        },
        splitLine: { lineStyle: { color: gridLineColor, type: "dashed" } },
      },
      series: [
        {
          type: "scatter",
          symbolSize: 11,
          itemStyle: { color: ptColor, borderColor: "#ffffff", borderWidth: 1.2 },
          emphasis: { scale: 1.35 },
          data: agg.scatterPoints.map((pt) => ({ name: pt.name, value: [pt.x, pt.y] })),
        },
      ],
    };
  }

  const firstValues = agg.series[0]?.values ?? [];
  const primaryTotal = firstValues.reduce((sum, n) => sum + (Number.isFinite(n) ? n : 0), 0);
  const primaryAvg = firstValues.length > 0 ? primaryTotal / firstValues.length : 0;

  if (visual.kind === "pie" || visual.kind === "donut") {
    const isDonut = visual.kind === "donut";
    return {
      ...baseAnim,
      color: palette,
      tooltip: {
        trigger: "item",
        backgroundColor: tooltipBg,
        borderColor: tooltipBorder,
        textStyle: { color: textColor, fontFamily: "Plus Jakarta Sans, sans-serif", fontSize: 12 },
        formatter: (params: unknown) => {
          const p = params as { name: string; value: number; percent: number };
          return `<strong>${p.name}</strong><br/>Valor: <span style="font-family:JetBrains Mono">${formatBiValue(p.value, visual.format)}</span><br/>Cuota: <strong>${p.percent}%</strong>`;
        },
      },
      legend: {
        bottom: 0,
        textStyle: { color: mutedColor, fontSize: 11 },
        type: "scroll",
      },
      series: [
        {
          name: visual.title,
          type: "pie",
          radius: isDonut ? ["44%", "72%"] : ["0%", "72%"],
          center: ["50%", "45%"],
          itemStyle: { borderRadius: 4, borderColor: tooltipBg, borderWidth: 2 },
          label: {
            show: visual.showLabels ?? false,
            color: textColor,
            fontSize: 10.5,
            formatter: "{b}: {d}%",
          },
          emphasis: {
            scaleSize: 6,
            itemStyle: { shadowBlur: 12, shadowColor: "rgba(157, 78, 221, 0.35)" },
          },
          data: agg.categories.map((cat, idx) => {
            const dimmed = Boolean(agg.selectedCategory && agg.selectedCategory !== cat);
            return {
              name: cat,
              value: firstValues[idx] ?? 0,
              itemStyle: {
                opacity: dimmed ? 0.28 : 1,
                borderColor: agg.selectedCategory === cat ? "#9D4EDD" : tooltipBg,
                borderWidth: agg.selectedCategory === cat ? 3 : 2,
              },
            };
          }),
        },
      ],
    };
  }

  if (visual.kind === "funnel") {
    return {
      ...baseAnim,
      color: palette,
      tooltip: {
        trigger: "item",
        backgroundColor: tooltipBg,
        borderColor: tooltipBorder,
        textStyle: { color: textColor, fontFamily: "Plus Jakarta Sans, sans-serif", fontSize: 12 },
        formatter: (params: unknown) => {
          const p = params as { name: string; value: number; percent: number };
          return `<strong>${p.name}</strong><br/><span style="font-family:JetBrains Mono">${formatBiValue(p.value, visual.format)}</span> (${p.percent}%)`;
        },
      },
      series: [
        {
          type: "funnel",
          left: "10%",
          top: 12,
          bottom: 14,
          width: "80%",
          sort: "descending",
          gap: 3,
          label: {
            show: true,
            position: "inside",
            color: "#FFFFFF",
            fontSize: 11,
            fontWeight: 600,
          },
          data: agg.categories.map((cat, idx) => ({
            name: cat,
            value: firstValues[idx] ?? 0,
            itemStyle: {
              opacity: agg.selectedCategory && agg.selectedCategory !== cat ? 0.3 : 0.96,
              borderColor: agg.selectedCategory === cat ? "#9D4EDD" : "#ffffff",
              borderWidth: agg.selectedCategory === cat ? 2.5 : 1,
            },
          })),
        },
      ],
    };
  }

  const isHorizontal = visual.kind === "bar";
  const isLineOrArea = visual.kind === "line" || visual.kind === "area";
  const isArea = visual.kind === "area";

  const catAxis: echarts.XAXisComponentOption | echarts.YAXisComponentOption = {
    type: "category",
    data: agg.categories,
    boundaryGap: !isLineOrArea,
    axisLabel: {
      color: mutedColor,
      fontSize: 10.5,
      interval: 0,
      rotate: !isHorizontal && agg.categories.length > 6 ? 20 : 0,
    },
    axisLine: { lineStyle: { color: gridLineColor } },
  };

  const valAxis: echarts.XAXisComponentOption | echarts.YAXisComponentOption = {
    type: "value",
    axisLabel: {
      color: mutedColor,
      fontSize: 10.5,
      fontFamily: "JetBrains Mono, monospace",
      formatter: (v: number) =>
        formatBiValue(v, visual.format === "currency" ? "compact" : visual.format),
    },
    splitLine: { lineStyle: { color: gridLineColor, type: "dashed" } },
  };

  return {
    ...baseAnim,
    color: visual.accentColor ? [visual.accentColor, ...palette] : palette,
    tooltip: {
      trigger: "axis",
      axisPointer: { type: isLineOrArea ? "line" : "shadow" },
      backgroundColor: tooltipBg,
      borderColor: tooltipBorder,
      textStyle: { color: textColor, fontFamily: "Plus Jakarta Sans, sans-serif", fontSize: 12 },
      formatter: (params: unknown) => {
        const list = Array.isArray(params) ? (params as Array<{ axisValue: string; seriesName: string; value: number; color: string }>) : [];
        if (list.length === 0) return "";
        const cat = list[0].axisValue;
        const rowsHtml = list
          .map((item) => {
            const share = primaryTotal > 0 ? ((item.value / primaryTotal) * 100).toFixed(1) : "0.0";
            const vsAvg =
              primaryAvg > 0
                ? `${item.value >= primaryAvg ? "+" : ""}${(((item.value - primaryAvg) / primaryAvg) * 100).toFixed(0)}% vs prom.`
                : "";
            return `<div><span style="display:inline-block;width:8px;height:8px;border-radius:2px;background:${item.color};margin-right:6px;"></span>${item.seriesName}: <strong style="font-family:JetBrains Mono">${formatBiValue(item.value, visual.format)}</strong> <small style="opacity:0.75">(${share}%${vsAvg ? ` · ${vsAvg}` : ""})</small></div>`;
          })
          .join("");
        return `<div style="margin-bottom:4px;font-weight:700">${cat}</div>${rowsHtml}`;
      },
    },
    legend:
      agg.series.length > 1
        ? { top: 0, textStyle: { color: mutedColor, fontSize: 11 } }
        : undefined,
    grid: {
      left: 12,
      right: 16,
      top: agg.series.length > 1 ? 30 : 14,
      bottom: 10,
      containLabel: true,
    },
    xAxis: (isHorizontal ? valAxis : catAxis) as echarts.XAXisComponentOption,
    yAxis: (isHorizontal ? catAxis : valAxis) as echarts.YAXisComponentOption,
    series: agg.series.map((s, seriesIdx) => {
      const baseColor = (visual.accentColor && seriesIdx === 0 ? visual.accentColor : palette[seriesIdx % palette.length]) ?? "#9D4EDD";
      if (isLineOrArea) {
        return {
          name: s.name,
          type: "line" as const,
          smooth: visual.smooth ?? true,
          stack: visual.stacked ? "total" : undefined,
          symbolSize: 7,
          lineStyle: { width: 2.5 },
          areaStyle: isArea ? { opacity: 0.2 } : undefined,
          label: {
            show: visual.showLabels ?? false,
            position: "top" as const,
            color: textColor,
            fontSize: 9.5,
            fontFamily: "JetBrains Mono, monospace",
            formatter: (p: { value: unknown }) =>
              formatBiValue(Number(p.value), visual.format === "currency" ? "compact" : visual.format),
          },
          data: s.values,
        };
      }
      return {
        name: s.name,
        type: "bar" as const,
        stack: visual.stacked ? "total" : undefined,
        barMaxWidth: 38,
        itemStyle: {
          borderRadius: isHorizontal ? [0, 4, 4, 0] : [4, 4, 0, 0],
        },
        label: {
          show: visual.showLabels ?? false,
          position: isHorizontal ? ("right" as const) : ("top" as const),
          color: textColor,
          fontSize: 9.5,
          fontFamily: "JetBrains Mono, monospace",
          formatter: (p: { value: unknown }) =>
            formatBiValue(Number(p.value), visual.format === "currency" ? "compact" : visual.format),
        },
        data: s.values.map((val, idx) => {
          const cat = agg.categories[idx];
          const dimmed = Boolean(agg.selectedCategory && agg.selectedCategory !== cat);
          const selected = agg.selectedCategory === cat;
          return {
            value: val,
            itemStyle: {
              color: seriesIdx === 0 && agg.series.length === 1 && !visual.accentColor
                ? palette[idx % palette.length]
                : baseColor,
              opacity: dimmed ? 0.28 : 1,
              borderColor: selected ? "#14171F" : undefined,
              borderWidth: selected ? 2 : 0,
            },
          };
        }),
      };
    }),
  };
}

export function buildSparklineOption(values: number[], accent: string): echarts.EChartsOption {
  return {
    animationDuration: 180,
    grid: { left: 2, right: 2, top: 4, bottom: 2 },
    xAxis: { type: "category", show: false, data: values.map((_, i) => String(i)) },
    yAxis: { type: "value", show: false },
    tooltip: { show: false },
    series: [
      {
        type: "line",
        data: values,
        smooth: true,
        symbol: "none",
        lineStyle: { color: accent, width: 2 },
        areaStyle: { color: accent, opacity: 0.16 },
      },
    ],
  };
}
