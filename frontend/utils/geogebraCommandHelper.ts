/**
 * GeoGebra 命令验证与自动修正工具
 * 
 * 功能：
 * 1. 记录每个命令的执行结果
 * 2. 对失败的命令尝试自动修正
 * 3. 维护常见错误命令的修正映射
 */

// 命令执行结果
export interface CommandExecutionResult {
    originalCommand: string;
    executedCommand: string;
    success: boolean;
    corrected: boolean;
    error?: string;
    correctionNote?: string;
}

// 命令修正规则类型
interface CorrectionRule {
    pattern: RegExp;
    replacement: string | ((match: RegExpMatchArray, api: GeoGebraAPI) => string | null);
    description: string;
}

// GeoGebra API 类型
interface GeoGebraAPI {
    evalCommand: (cmd: string) => boolean;
    setColor: (objName: string, r: number, g: number, b: number) => void;
    setFilling: (objName: string, opacity: number) => void;
    setLineStyle: (objName: string, style: number) => void;
    setLineThickness: (objName: string, thickness: number) => void;
    setVisible: (objName: string, visible: boolean) => void;
    setLabelVisible: (objName: string, visible: boolean) => void;
    exists: (objName: string) => boolean;
}

// 颜色名称到 RGB 的映射
const COLOR_MAP: Record<string, [number, number, number]> = {
    'red': [255, 0, 0],
    'green': [0, 255, 0],
    'blue': [0, 0, 255],
    'yellow': [255, 255, 0],
    'orange': [255, 165, 0],
    'purple': [128, 0, 128],
    'pink': [255, 192, 203],
    'black': [0, 0, 0],
    'white': [255, 255, 255],
    'gray': [128, 128, 128],
    'grey': [128, 128, 128],
    'cyan': [0, 255, 255],
    'magenta': [255, 0, 255],
    'brown': [139, 69, 19],
};

/**
 * 命令修正规则列表
 * 按优先级排序，匹配到第一个规则后停止
 */
const CORRECTION_RULES: CorrectionRule[] = [
    // SetColor 修正 (Hex 颜色支持)
    {
        pattern: /^SetColor\s*\(\s*(\w+)\s*,\s*"?#([0-9a-fA-F]{6})"?\s*\)$/i,
        replacement: (match, api) => {
            const objName = match[1];
            const hex = match[2];
            const r = parseInt(hex.substring(0, 2), 16);
            const g = parseInt(hex.substring(2, 4), 16);
            const b = parseInt(hex.substring(4, 6), 16);
            if (api.exists(objName)) {
                api.setColor(objName, r, g, b);
                return `__API_CALL__:setColor("${objName}", ${r}, ${g}, ${b})`;
            }
            return null;
        },
        description: '使用 API setColor 方法设置十六进制颜色'
    },

    // SetColor 命令修正 - 使用 API 方法替代 (现有规则)
    {
        pattern: /^SetColor\s*\(\s*(\w+)\s*,\s*"?(\w+)"?\s*\)$/i,
        replacement: (match, api) => {
            const objName = match[1];
            const colorName = match[2].toLowerCase();
            const rgb = COLOR_MAP[colorName];
            if (rgb && api.exists(objName)) {
                api.setColor(objName, rgb[0], rgb[1], rgb[2]);
                return `__API_CALL__:setColor("${objName}", ${rgb.join(', ')})`;
            }
            return null;
        },
        description: '使用 API setColor 方法替代 SetColor 命令'
    },

    // Intersect Ray 修正: 将 Ray 转换为 Line 进行求交
    // 错误: C = Intersect(rayBC, rayAC)
    // 修正: C = Intersect(Line(rayBC), Line(rayAC))
    {
        pattern: /^(\w+)\s*=\s*Intersect\s*\(\s*(ray\w+)\s*,\s*(ray\w+)\s*\)$/i,
        replacement: "$1 = Intersect(Line($2), Line($3))",
        description: '将射线求交转换为直线求交 (GeoGebra 限制)'
    },

    // Segment with Ray endpoints 修正
    // 错误: segAC = Segment(A, C) 当 C 是射线交点时可能失败
    // 修正: 重新定义 C 为 Line 交点 (通常上面的规则会先解决点的问题，这里作为后备)
    // 实际上 Segment(Point, Point) 应该总是工作的，除非点不存在。
    // 如果点不存在，Segment 必定失败。所以重点是修复点的定义。

    // Angle 命令修正 (3点角度)
    // 错误: ang3 = Angle(O, A, C) -> 如果点不存在则失败
    // 但有时 Angle(Point, Point, Point) 在某些版本不可用? 通常是可用的。
    // 可能的问题是点的顺序或点不存在。

    // SetFillOpacity 修正 -使用 setFilling API
    {
        // 支持 () 和 []，支持数字或变量作为透明度
        pattern: /^SetFillOpacity\s*[([][\s]*([^{},]+)[\s]*,[\s]*([^{})\]]+)[\s]*[)\]]$/i,
        replacement: (match, api) => {
            const objName = match[1].trim();
            const opacityStr = match[2].trim();
            const opacity = parseFloat(opacityStr);

            // 如果对象存在且透明度是数字
            if (api.exists(objName) && !isNaN(opacity)) {
                api.setFilling(objName, opacity);
                return `__API_CALL__:setFilling("${objName}", ${opacity})`;
            }

            // 即使对象不存在，也返回 SetFilling 命令
            // 这样即使对象不存在，也会报"执行失败"而不是"未知命令"
            return `SetFilling(${objName}, ${opacityStr})`;
        },
        description: '使用 API setFilling 方法或 SetFilling 命令替代 SetFillOpacity'
    },

    // SetLineStyle 修正
    {
        pattern: /^SetLineStyle\s*\(\s*(\w+)\s*,\s*(\d+)\s*\)$/i,
        replacement: (match, api) => {
            const objName = match[1];
            const style = parseInt(match[2]);
            if (api.exists(objName)) {
                api.setLineStyle(objName, style);
                return `__API_CALL__:setLineStyle("${objName}", ${style})`;
            }
            return null;
        },
        description: '使用 API setLineStyle 方法替代 SetLineStyle 命令'
    },

    // SetLineThickness 修正
    {
        pattern: /^SetLineThickness\s*\(\s*(\w+)\s*,\s*(\d+)\s*\)$/i,
        replacement: (match, api) => {
            const objName = match[1];
            const thickness = parseInt(match[2]);
            if (api.exists(objName)) {
                api.setLineThickness(objName, thickness);
                return `__API_CALL__:setLineThickness("${objName}", ${thickness})`;
            }
            return null;
        },
        description: '使用 API setLineThickness 方法替代'
    },

    // ShowLabel 修正
    {
        pattern: /^ShowLabel\s*\(\s*(\w+)\s*,\s*(true|false)\s*\)$/i,
        replacement: (match, api) => {
            const objName = match[1];
            const visible = match[2].toLowerCase() === 'true';
            if (api.exists(objName)) {
                api.setLabelVisible(objName, visible);
                return `__API_CALL__:setLabelVisible("${objName}", ${visible})`;
            }
            return null;
        },
        description: '使用 API setLabelVisible 方法替代'
    },

    // SetVisible 修正
    {
        pattern: /^SetVisible\s*\(\s*(\w+)\s*,\s*(true|false)\s*\)$/i,
        replacement: (match, api) => {
            const objName = match[1];
            const visible = match[2].toLowerCase() === 'true';
            if (api.exists(objName)) {
                api.setVisible(objName, visible);
                return `__API_CALL__:setVisible("${objName}", ${visible})`;
            }
            return null;
        },
        description: '使用 API setVisible 方法替代'
    },
];

/**
 * 尝试修正失败的命令
 */
function tryCorrectCommand(command: string, api: GeoGebraAPI): { corrected: string | null; note: string } | null {
    for (const rule of CORRECTION_RULES) {
        const match = command.match(rule.pattern);
        if (match) {
            if (typeof rule.replacement === 'function') {
                const result = rule.replacement(match, api);
                if (result) {
                    return { corrected: result, note: rule.description };
                }
            } else {
                const corrected = command.replace(rule.pattern, rule.replacement);
                return { corrected, note: rule.description };
            }
        }
    }
    return null;
}

/**
 * 执行单个命令，支持自动修正
 */
export function executeCommand(command: string, api: GeoGebraAPI): CommandExecutionResult {
    const result: CommandExecutionResult = {
        originalCommand: command,
        executedCommand: command,
        success: false,
        corrected: false,
    };

    // 首次尝试执行原始命令
    // ⚠️ 特殊处理：对于已知不存在的命令（如 SetFillOpacity），直接进行修正，
    // 以避免 GeoGebra 弹出错误窗口
    if (command.match(/^SetFillOpacity/i)) {
        const preCorrection = tryCorrectCommand(command, api);
        if (preCorrection && preCorrection.corrected) {
            result.corrected = true;
            result.correctionNote = preCorrection.note + ' (Pre-corrected)';

            if (preCorrection.corrected.startsWith('__API_CALL__:')) {
                result.executedCommand = preCorrection.corrected.replace('__API_CALL__:', '');
                result.success = true;
                return result;
            }

            // 尝试执行修正后的命令
            try {
                const evalResult = api.evalCommand(preCorrection.corrected);
                result.executedCommand = preCorrection.corrected;
                if (evalResult) {
                    result.success = true;
                    return result;
                }
            } catch (err) {
                // 如果修正后仍失败，继续流程（可能会记录错误）
                result.error = `Pre-correction failed: ${err instanceof Error ? err.message : String(err)}`;
            }
        }
    }

    try {
        const evalResult = api.evalCommand(command);
        if (evalResult) {
            result.success = true;
            return result;
        }
    } catch (err) {
        result.error = err instanceof Error ? err.message : String(err);
    }

    // 命令失败，尝试修正
    const correction = tryCorrectCommand(command, api);
    if (correction && correction.corrected) {
        result.corrected = true;
        result.correctionNote = correction.note;

        // 如果是 API 调用，已经在 tryCorrectCommand 中执行了
        if (correction.corrected.startsWith('__API_CALL__:')) {
            result.executedCommand = correction.corrected.replace('__API_CALL__:', '');
            result.success = true;
            return result;
        }

        // 尝试执行修正后的命令
        try {
            const evalResult = api.evalCommand(correction.corrected);
            result.executedCommand = correction.corrected;
            if (evalResult) {
                result.success = true;
            } else {
                result.error = '修正后的命令仍返回 false';
            }
        } catch (err) {
            result.error = `修正后仍失败: ${err instanceof Error ? err.message : String(err)}`;
        }
    } else {
        result.error = result.error || '命令返回 false，无可用修正规则';
    }

    return result;
}

/**
 * 批量执行命令
 */
export function executeCommands(
    commands: Array<{ command: string }>,
    api: GeoGebraAPI
): CommandExecutionResult[] {
    return commands.map(cmd => executeCommand(cmd.command, api));
}

/**
 * 生成执行报告摘要
 */
export function generateExecutionSummary(results: CommandExecutionResult[]): {
    total: number;
    success: number;
    failed: number;
    corrected: number;
} {
    return {
        total: results.length,
        success: results.filter(r => r.success).length,
        failed: results.filter(r => !r.success).length,
        corrected: results.filter(r => r.corrected && r.success).length,
    };
}
