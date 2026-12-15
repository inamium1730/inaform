import {
    FIELD_TYPES,
    MAX_EXPIRY_DAYS,
    MAX_FIELD_DESCRIPTION_LENGTH,
    MAX_FIELD_LABEL_LENGTH,
    MAX_FORM_DESCRIPTION_LENGTH,
    MAX_FORM_TITLE_LENGTH,
    MIN_EXPIRY_DAYS,
} from "../constants.js";
import { parseDateKey } from "./time-utils.js";

/**
 * フォーム定義（公開前チェック）を検証し、エラーメッセージ一覧を返す。
 * @param {object} form
 * @returns {string[]}
 */
export const validateFormDefinition = (form) => {
    const errors = [];
    const title = typeof form?.title === "string" ? form.title.trim() : "";
    if (!title) {
        errors.push("フォームタイトルを入力してください。");
    } else if (title.length > MAX_FORM_TITLE_LENGTH) {
        errors.push(`フォームタイトルは${MAX_FORM_TITLE_LENGTH}文字以内で入力してください。`);
    }

    const description = typeof form?.description === "string" ? form.description : "";
    if (description.length > MAX_FORM_DESCRIPTION_LENGTH) {
        errors.push(`説明文は${MAX_FORM_DESCRIPTION_LENGTH}文字以内で入力してください。`);
    }

    const expiryDays = Number(form?.expiryDays);
    if (!Number.isInteger(expiryDays) || expiryDays < MIN_EXPIRY_DAYS || expiryDays > MAX_EXPIRY_DAYS) {
        errors.push(`有効期限は${MIN_EXPIRY_DAYS}日〜${MAX_EXPIRY_DAYS}日の整数で指定してください。`);
    }

    const fields = Array.isArray(form?.fields) ? form.fields : [];
    if (fields.length === 0) {
        errors.push("少なくとも1つの質問要素を追加してください。");
    }

    fields.forEach((field, index) => {
        const prefix = `質問 ${index + 1}`;
        const label = typeof field?.label === "string" ? field.label.trim() : "";
        if (!label) {
            errors.push(`${prefix}: 質問タイトルを入力してください。`);
        } else if (label.length > MAX_FIELD_LABEL_LENGTH) {
            errors.push(`${prefix}: 質問タイトルは${MAX_FIELD_LABEL_LENGTH}文字以内にしてください。`);
        }

        const desc = typeof field?.description === "string" ? field.description : "";
        if (desc.length > MAX_FIELD_DESCRIPTION_LENGTH) {
            errors.push(`${prefix}: 補足説明は${MAX_FIELD_DESCRIPTION_LENGTH}文字以内にしてください。`);
        }

        if (field.type === FIELD_TYPES.DATE || field.type === FIELD_TYPES.SCHEDULE) {
            const startMs = parseDateKey(field.minDate);
            const endMs = parseDateKey(field.maxDate);
            if (field.minDate && startMs === null) {
                errors.push(`${prefix}: 開始日の形式が不正です。`);
            }
            if (field.maxDate && endMs === null) {
                errors.push(`${prefix}: 終了日の形式が不正です。`);
            }
            if (startMs !== null && endMs !== null && startMs > endMs) {
                errors.push(`${prefix}: 期間の開始日は終了日以前にしてください。`);
            }
        }

        if (
            field.type === FIELD_TYPES.RADIO ||
            field.type === FIELD_TYPES.CHECKBOX ||
            field.type === FIELD_TYPES.SELECT
        ) {
            const cleanedOptions = Array.isArray(field.options)
                ? field.options.map((opt) => String(opt).trim()).filter(Boolean)
                : [];
            if (cleanedOptions.length === 0) {
                errors.push(`${prefix}: 選択肢を1つ以上入力してください。`);
            }
            if (field.type === FIELD_TYPES.CHECKBOX) {
                const minSel = field.minSelect === null || field.minSelect === undefined || field.minSelect === "" ? null : Number(field.minSelect);
                const maxSel = field.maxSelect === null || field.maxSelect === undefined || field.maxSelect === "" ? null : Number(field.maxSelect);
                if (minSel !== null && (!Number.isInteger(minSel) || minSel < 0)) {
                    errors.push(`${prefix}: 最小選択数は0以上の整数にしてください。`);
                }
                if (maxSel !== null && (!Number.isInteger(maxSel) || maxSel < 1)) {
                    errors.push(`${prefix}: 最大選択数は1以上の整数にしてください。`);
                }
                if (minSel !== null && maxSel !== null && minSel > maxSel) {
                    errors.push(`${prefix}: 最小選択数は最大選択数以下にしてください。`);
                }
                if (minSel !== null && minSel > cleanedOptions.length) {
                    errors.push(`${prefix}: 最小選択数が選択肢数を超えています。`);
                }
            }
        }

        if (field.type === FIELD_TYPES.TEXT || field.type === FIELD_TYPES.TEXTAREA) {
            const maxLen = field.maxLength === null || field.maxLength === undefined || field.maxLength === "" ? null : Number(field.maxLength);
            if (maxLen !== null && (!Number.isInteger(maxLen) || maxLen < 1)) {
                errors.push(`${prefix}: 最大文字数は1以上の整数にしてください。`);
            }
        }
    });

    return errors;
};

/**
 * 回答内容を検証し、フィールドIDごとのエラーマップと総エラー件数を返す。
 * @param {Array<object>} fields
 * @param {Record<string, any>} answers
 * @returns {{ isValid: boolean, fieldErrors: Record<string, string> }}
 */
export const validateAnswers = (fields, answers) => {
    const fieldErrors = {};
    const safeAnswers = answers && typeof answers === "object" ? answers : {};

    for (const field of fields) {
        const val = safeAnswers[field.id];
        const isRequired = Boolean(field.required);

        if (field.type === FIELD_TYPES.DATE) {
            const noneSelected = Boolean(val?.none) && field.allowNone !== false;
            const dates = Array.isArray(val?.dates) ? val.dates : [];
            if (!noneSelected && isRequired && dates.length === 0) {
                fieldErrors[field.id] = "日付を1つ以上選択してください。";
            } else if (!noneSelected && dates.length > 0) {
                const minMs = parseDateKey(field.minDate);
                const maxMs = parseDateKey(field.maxDate);
                for (const key of dates) {
                    const ms = parseDateKey(key);
                    if (ms === null) {
                        fieldErrors[field.id] = "不正な日付が含まれています。";
                        break;
                    }
                    if ((minMs !== null && ms < minMs) || (maxMs !== null && ms > maxMs)) {
                        fieldErrors[field.id] = "指定期間外の日付が含まれています。";
                        break;
                    }
                }
            }
            continue;
        }

        if (field.type === FIELD_TYPES.SCHEDULE) {
            const ranges = Array.isArray(val?.ranges) ? val.ranges : [];
            const validRanges = ranges.filter(
                (r) => typeof r?.startMs === "number" && typeof r?.endMs === "number" && r.endMs > r.startMs,
            );
            if (isRequired && validRanges.length === 0) {
                fieldErrors[field.id] = "スケジュール範囲を1つ以上選択してください。";
            }
            continue;
        }

        if (field.type === FIELD_TYPES.RADIO) {
            const selected = typeof val?.value === "string" ? val.value : "";
            const otherText = typeof val?.otherText === "string" ? val.otherText.trim() : "";
            if (isRequired && !selected) {
                fieldErrors[field.id] = "いずれかの選択肢を選んでください。";
            } else if (selected === "__other__" && field.allowOther && !otherText) {
                fieldErrors[field.id] = "「その他」の内容を入力してください。";
            }
            continue;
        }

        if (field.type === FIELD_TYPES.CHECKBOX) {
            const selectedList = Array.isArray(val) ? val.filter((x) => typeof x === "string" && x) : [];
            const minSel = typeof field.minSelect === "number" ? field.minSelect : null;
            const maxSel = typeof field.maxSelect === "number" ? field.maxSelect : null;

            if (isRequired && selectedList.length === 0) {
                fieldErrors[field.id] = "1つ以上選択してください。";
            } else if (selectedList.length > 0 || isRequired) {
                if (minSel !== null && selectedList.length < minSel) {
                    fieldErrors[field.id] = `${minSel}個以上選択してください。`;
                } else if (maxSel !== null && selectedList.length > maxSel) {
                    fieldErrors[field.id] = `${maxSel}個以内で選択してください。`;
                }
            }
            continue;
        }

        if (field.type === FIELD_TYPES.SELECT) {
            const selected = typeof val === "string" ? val : "";
            if (isRequired && !selected) {
                fieldErrors[field.id] = "項目を選択してください。";
            }
            continue;
        }

        if (field.type === FIELD_TYPES.TEXT || field.type === FIELD_TYPES.TEXTAREA) {
            const text = typeof val === "string" ? val : "";
            const trimmed = text.trim();
            const maxLen = typeof field.maxLength === "number" && field.maxLength > 0 ? field.maxLength : null;
            if (isRequired && !trimmed) {
                fieldErrors[field.id] = "内容を入力してください。";
            } else if (maxLen !== null && text.length > maxLen) {
                fieldErrors[field.id] = `${maxLen}文字以内で入力してください。`;
            }
        }
    }

    return {
        isValid: Object.keys(fieldErrors).length === 0,
        fieldErrors,
    };
};
