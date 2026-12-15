import { RESULT_VISIBILITY } from "../constants.js";
import { recordRecentForm } from "../lib/local-store.js";
import { fetchFormById, fetchMyResponse, submitResponse } from "../lib/supabase.js";
import { formatDateTimeLabel, formatRelativeExpiry } from "../lib/time-utils.js";
import { createMemberChip, el, mountContent } from "../ui/dom.js";
import { createFormRenderer } from "../ui/form-renderer.js";
import { createIcon } from "../ui/icons.js";
import { showToast } from "../ui/toast.js";

/**
 * 共有リンクで開くフォーム回答画面を描画する。
 */
export const renderAnswerView = ({ formId, currentUser, onOpenResults, onGoHome }) => {
    const root = el("div", { className: "stack-md" });
    mountContent(
        root,
        el("div", { className: "ina-container", style: { textAlign: "center" } }, "フォームを読み込み中..."),
    );

    let isEditingExisting = false;

    const loadAndRender = async () => {
        try {
            const loaded = await fetchFormById(formId);
            if (!loaded) {
                mountContent(
                    root,
                    el(
                        "div",
                        { className: "ina-container stack-md", style: { textAlign: "center" } },
                        el("h2", { style: { margin: "0", fontSize: "var(--ina-text-lg)" } }, "フォームにアクセスできません"),
                        el(
                            "p",
                            { className: "muted-text", style: { margin: "0" } },
                            "このフォームは有効期限が切れたか、作成者によって終了・削除されています。",
                        ),
                        el(
                            "button",
                            { type: "button", className: "ina-btn ina-btn--primary", onClick: onGoHome },
                            "ホームへ戻る",
                        ),
                    ),
                );
                return;
            }

            const { form, creatorProfile } = loaded;
            recordRecentForm(currentUser.discordId, {
                id: form.id,
                title: form.title,
                kind: form.creatorDiscordId === currentUser.discordId ? "published" : "answered",
                expiresAt: form.expiresAt,
            });

            const existingResp = await fetchMyResponse(form.id, currentUser.discordId);
            const isCreator = form.creatorDiscordId === currentUser.discordId;
            const canViewResults =
                isCreator ||
                form.resultVisibility === RESULT_VISIBILITY.PUBLIC ||
                (form.resultVisibility === RESULT_VISIBILITY.RESPONDENTS && existingResp !== null);

            const renderFormPage = () => {
                const headerCard = el(
                    "div",
                    { className: "ina-container stack-sm" },
                    el(
                        "div",
                        { className: "row-between", style: { flexWrap: "wrap" } },
                        el("span", { className: "ina-badge ina-badge--accent" }, formatRelativeExpiry(form.expiresAt)),
                        el("span", { className: "muted-text" }, `終了: ${formatDateTimeLabel(form.expiresAt)}`),
                    ),
                    el("h1", { className: "page-title" }, form.title),
                    form.description
                        ? el("p", { className: "muted-text", style: { margin: "0", whiteSpace: "pre-wrap" } }, form.description)
                        : null,
                    el(
                        "div",
                        { className: "row-between", style: { flexWrap: "wrap", marginTop: "6px" } },
                        el(
                            "div",
                            { className: "row-wrap" },
                            el("span", { className: "muted-text" }, "作成者:"),
                            createMemberChip(creatorProfile, form.creatorDiscordId),
                        ),
                        canViewResults
                            ? el(
                                  "button",
                                  {
                                      type: "button",
                                      className: "ina-btn ina-btn--tonal ina-btn--sm",
                                      onClick: () => onOpenResults(form.id),
                                  },
                                  createIcon("barChart", 15),
                                  el("span", {}, "集計結果を見る"),
                              )
                            : null,
                    ),
                );

                // 回答済みで編集モードでない場合
                if (existingResp && !isEditingExisting) {
                    mountContent(
                        root,
                        headerCard,
                        el(
                            "div",
                            { className: "ina-container stack-md", style: { textAlign: "center" } },
                            el("div", { style: { fontSize: "var(--ina-text-lg)", fontWeight: "800" } }, "回答はすでに送信されています"),
                            el(
                                "p",
                                { className: "muted-text", style: { margin: "0" } },
                                `送信日時: ${formatDateTimeLabel(existingResp.updatedAt)}`,
                            ),
                            el(
                                "div",
                                { className: "row-wrap", style: { justifyContent: "center" } },
                                form.allowEdit
                                    ? el(
                                          "button",
                                          {
                                              type: "button",
                                              className: "ina-btn ina-btn--primary",
                                              onClick: () => {
                                                  isEditingExisting = true;
                                                  renderFormPage();
                                              },
                                          },
                                          createIcon("edit", 16),
                                          el("span", {}, "回答を編集"),
                                      )
                                    : el("span", { className: "ina-badge" }, "このフォームは送信後の編集が許可されていません"),
                                canViewResults
                                    ? el(
                                          "button",
                                          {
                                              type: "button",
                                              className: "ina-btn ina-btn--tonal",
                                              onClick: () => onOpenResults(form.id),
                                          },
                                          createIcon("barChart", 16),
                                          el("span", {}, "集計結果を見る"),
                                      )
                                    : null,
                            ),
                        ),
                    );
                    return;
                }

                const formRenderer = createFormRenderer({
                    fields: form.fields,
                    initialAnswers: existingResp?.answers ?? {},
                    submitLabel: existingResp ? "回答を上書き更新" : "回答を送信",
                    onSubmit: async (answers) => {
                        try {
                            await submitResponse(
                                form.id,
                                currentUser.discordId,
                                answers,
                                Boolean(existingResp),
                            );
                            showToast(existingResp ? "回答を更新しました。" : "回答を送信しました。");
                            isEditingExisting = false;
                            await loadAndRender();
                        } catch (err) {
                            showToast(err instanceof Error ? err.message : "送信に失敗しました。", "error");
                        }
                    },
                });

                mountContent(
                    root,
                    headerCard,
                    existingResp && isEditingExisting
                        ? el(
                              "div",
                              { className: "row-between" },
                              el("span", { className: "ina-badge ina-badge--warning" }, "回答を編集中"),
                              el(
                                  "button",
                                  {
                                      type: "button",
                                      className: "ina-btn ina-btn--ghost ina-btn--sm",
                                      onClick: () => {
                                          isEditingExisting = false;
                                          renderFormPage();
                                      },
                                  },
                                  "キャンセル",
                              ),
                          )
                        : null,
                    formRenderer,
                );
            };

            renderFormPage();
        } catch (err) {
            mountContent(
                root,
                el(
                    "div",
                    { className: "error-banner" },
                    err instanceof Error ? err.message : "フォームの読み込み中にエラーが発生しました。",
                ),
            );
        }
    };

    void loadAndRender();
    return root;
};
