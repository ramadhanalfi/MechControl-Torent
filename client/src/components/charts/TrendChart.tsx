import { LineChart } from 'echarts/charts';
import { GridComponent, LegendComponent, TooltipComponent } from 'echarts/components';
import * as echarts from 'echarts/core';
import { CanvasRenderer } from 'echarts/renderers';
import { useEffect, useRef } from 'react';
import { useScadaStore } from '../../store/useScadaStore';

echarts.use([LineChart, GridComponent, LegendComponent, TooltipComponent, CanvasRenderer]);

const SERIES = [
  { id: 'LIT-101', name: 'LIT-101 raw tank (%)', color: '#7fb3d5', axis: 0, hidden: false },
  { id: 'LIT-401', name: 'LIT-401 clear tank (%)', color: '#5ec4a2', axis: 0, hidden: false },
  { id: 'AIT-201', name: 'AIT-201 raw turbidity (NTU)', color: '#d6b25e', axis: 0, hidden: false },
  { id: 'PDIT-301', name: 'PDIT-301 filter ΔP (bar)', color: '#c08bd6', axis: 1, hidden: false },
  { id: 'AIT-203', name: 'AIT-203 post-coag. turbidity (NTU)', color: '#e08a6a', axis: 0, hidden: true },
];

export function TrendChart() {
  const el = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!el.current) return;
    const chart = echarts.init(el.current, undefined, { renderer: 'canvas' });
    const axisText = { color: '#8792a3', fontSize: 11 };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const option: any = {
      animation: false,
      backgroundColor: 'transparent',
      textStyle: { fontFamily: 'Segoe UI, system-ui, sans-serif' },
      grid: { left: 46, right: 52, top: 36, bottom: 26 },
      legend: {
        top: 4,
        textStyle: { color: '#cfd5df', fontSize: 12 },
        inactiveColor: '#4a5361',
        selected: Object.fromEntries(SERIES.map((s) => [s.name, !s.hidden])),
      },
      tooltip: {
        trigger: 'axis',
        backgroundColor: '#232832',
        borderColor: '#3d4757',
        textStyle: { color: '#cfd5df', fontSize: 12 },
        valueFormatter: (v: number) => (typeof v === 'number' ? v.toFixed(2) : String(v)),
      },
      xAxis: { type: 'time', axisLabel: axisText, axisLine: { lineStyle: { color: '#3d4757' } }, splitLine: { show: false } },
      yAxis: [
        { type: 'value', min: 0, max: 100, axisLabel: axisText, splitLine: { lineStyle: { color: '#232a35' } } },
        { type: 'value', min: 0, max: 2.5, axisLabel: axisText, splitLine: { show: false } },
      ],
      series: SERIES.map((s) => ({
        id: s.id,
        name: s.name,
        type: 'line',
        yAxisIndex: s.axis,
        showSymbol: false,
        lineStyle: { width: 1.8, color: s.color },
        itemStyle: { color: s.color },
        data: [],
      })),
    };
    chart.setOption(option);

    const refresh = () => {
      const { trend } = useScadaStore.getState();
      chart.setOption({ series: SERIES.map((s) => ({ id: s.id, data: trend[s.id] ?? [] })) } as never);
    };
    refresh();
    const unsub = useScadaStore.subscribe((s, prev) => {
      if (s.trendVersion !== prev.trendVersion) refresh();
    });
    const ro = new ResizeObserver(() => chart.resize());
    ro.observe(el.current);
    return () => {
      unsub();
      ro.disconnect();
      chart.dispose();
    };
  }, []);

  return <div ref={el} className="h-full w-full" role="img" aria-label="Live multi-tag trend chart" />;
}
