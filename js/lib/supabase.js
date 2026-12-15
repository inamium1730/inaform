import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { SUPABASE_ANON_KEY, SUPABASE_URL, isSupabaseConfigured } from "../config.js";
import { DAY_MS, MAX_EXPIRY_DAYS, MIN_EXPIRY_DAYS, STORAGE_KEYS } from "../constants.js";

let cachedClient = null;

const getClient = () => {
    if (!isSupabaseConfigured()) {
        throw new Error("Supabase の設定（js/config.js）が完了していません。");
    }
    if (!cachedClient) {
        cachedClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
            auth: {
                persistSession: true,
                autoRefreshToken: true,
                detectSessionInUrl: true,
            },
        });
    }
    return cachedClient;
};

const readString = (obj, key) => {
    if (!obj || typeof obj !== "object") {
        return null;
    }
    const val = obj[key];
    return typeof val === "string" && val.trim().length > 0 ? val.trim() : null;
};

const generateFormId = () => {
    const alphabet = "abcdefghijkmnpqrstuvwxyz23456789";
    const bytes = new Uint8Array(12);
    crypto.getRandomValues(bytes);
    let out = "";
    for (const b of bytes) {
        out += alphabet[b % alphabet.length];
    }
    return out;
};

const mapFormRow = (row) => ({
    id: row.id,
    creatorDiscordId: row.creator_discord_id,
    title: row.title,
    description: row.description ?? "",
    fields: Array.isArray(row.fields) ? row.fields : [],
    allowEdit: Boolean(row.allow_edit),
    resultVisibility: row.result_visibility,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
});

const mapProfileRow = (row) => ({
    discordId: row.discord_id,
    displayName: row.display_name,
    avatarUrl: row.avatar_url ?? null,
    updatedAt: row.updated_at,
});

/**
 * OAuthリダイレクト前に現在のクエリパラメータを退避する。
 */
export const savePendingAuthQuery = () => {
    try {
        const search = window.location.search;
        if (search && search.length > 1) {
            window.sessionStorage.setItem(STORAGE_KEYS.PENDING_AUTH_QUERY, search);
        } else {
            window.sessionStorage.removeItem(STORAGE_KEYS.PENDING_AUTH_QUERY);
        }
    } catch {
        // sessionStorage 無効時は無視
    }
};

/**
 * OAuthリダイレクト前のクエリパラメータを取り出す。
 * @returns {string | null}
 */
export const consumePendingAuthQuery = () => {
    try {
        const val = window.sessionStorage.getItem(STORAGE_KEYS.PENDING_AUTH_QUERY);
        if (val) {
            window.sessionStorage.removeItem(STORAGE_KEYS.PENDING_AUTH_QUERY);
            return val;
        }
    } catch {
        return null;
    }
    return null;
};

/**
 * Discord OAuth2 によるログインを開始する。
 */
export const signInWithDiscord = async () => {
    const client = getClient();
    savePendingAuthQuery();
    const redirectTo = `${window.location.origin}${window.location.pathname}`;
    const { error } = await client.auth.signInWithOAuth({
        provider: "discord",
        options: { redirectTo },
    });
    if (error) {
        throw new Error(`Discord ログインに失敗しました: ${error.message}`);
    }
};

/**
 * ログアウトする。
 */
export const signOut = async () => {
    if (!isSupabaseConfigured()) {
        return;
    }
    const client = getClient();
    const { error } = await client.auth.signOut();
    if (error) {
        throw new Error(`ログアウトに失敗しました: ${error.message}`);
    }
};

/**
 * 現在の認証ユーザー情報を取得し、public.users テーブルへ同期する。
 * @returns {Promise<{discordId: string, displayName: string, avatarUrl: string | null, updatedAt: string} | null>}
 */
export const syncCurrentUserProfile = async () => {
    if (!isSupabaseConfigured()) {
        return null;
    }
    const client = getClient();
    const { data: sessionData, error: sessionError } = await client.auth.getSession();
    if (sessionError) {
        throw new Error(`認証状態の確認に失敗しました: ${sessionError.message}`);
    }

    const authUser = sessionData.session?.user;
    if (!authUser) {
        return null;
    }

    const meta = authUser.user_metadata;
    const discordId = readString(meta, "provider_id") ?? readString(meta, "sub");
    if (!discordId || !/^\d{1,20}$/.test(discordId)) {
        throw new Error("Discord ID を取得できませんでした。");
    }

    const displayName = (
        readString(meta, "full_name") ??
        readString(meta, "custom_claims")?.display_name ??
        readString(meta, "name") ??
        readString(meta, "user_name") ??
        `Discord-${discordId.slice(-4)}`
    ).slice(0, 64);

    const avatarUrl = readString(meta, "avatar_url");
    const updatedAt = new Date().toISOString();

    const { error: upsertError } = await client.from("users").upsert(
        {
            discord_id: discordId,
            display_name: displayName,
            avatar_url: avatarUrl,
            updated_at: updatedAt,
        },
        { onConflict: "discord_id" },
    );

    if (upsertError) {
        throw new Error(`プロフィール同期に失敗しました: ${upsertError.message}`);
    }

    return { discordId, displayName, avatarUrl, updatedAt };
};

/**
 * 認証状態変化の購読を開始する。
 * @param {() => void} onChange
 * @returns {() => void}
 */
export const subscribeAuthChanges = (onChange) => {
    if (!isSupabaseConfigured()) {
        return () => {};
    }
    const client = getClient();
    const { data } = client.auth.onAuthStateChange(() => {
        onChange();
    });
    return () => {
        data.subscription.unsubscribe();
    };
};

/**
 * 複数の Discord ID に対応するプロフィールを一括取得する。
 * @param {string[]} discordIds
 * @returns {Promise<Record<string, any>>}
 */
export const fetchUserProfilesByIds = async (discordIds) => {
    if (!isSupabaseConfigured() || discordIds.length === 0) {
        return {};
    }
    const client = getClient();
    const uniqueIds = Array.from(new Set(discordIds));
    const { data, error } = await client
        .from("users")
        .select("discord_id, display_name, avatar_url, updated_at")
        .in("discord_id", uniqueIds);

    if (error) {
        throw new Error(`メンバー情報の取得に失敗しました: ${error.message}`);
    }

    const map = {};
    for (const row of data ?? []) {
        const profile = mapProfileRow(row);
        map[profile.discordId] = profile;
    }
    return map;
};

/**
 * フォームを Supabase に公開する（公開後の編集は不可）。
 * @param {object} draft
 * @param {object} currentUser
 * @returns {Promise<object>}
 */
export const publishForm = async (draft, currentUser) => {
    const client = getClient();
    const clampedDays = Math.min(
        MAX_EXPIRY_DAYS,
        Math.max(MIN_EXPIRY_DAYS, Math.trunc(Number(draft.expiryDays) || 7)),
    );
    const createdMs = Date.now();
    const expiresMs = createdMs + clampedDays * DAY_MS - 1000;
    const id = generateFormId();

    const payload = {
        id,
        creator_discord_id: currentUser.discordId,
        title: draft.title.trim(),
        description: (draft.description ?? "").trim(),
        fields: draft.fields,
        allow_edit: draft.allowEdit !== false,
        result_visibility: draft.resultVisibility,
        created_at: new Date(createdMs).toISOString(),
        expires_at: new Date(expiresMs).toISOString(),
    };

    const { data, error } = await client.from("forms").insert(payload).select("*").single();
    if (error) {
        throw new Error(`フォームの公開に失敗しました: ${error.message}`);
    }
    return mapFormRow(data);
};

/**
 * 自分が作成した有効期限内の公開フォーム一覧を Supabase から取得する。
 * @param {string} creatorDiscordId
 * @returns {Promise<Array<object>>}
 */
export const fetchMyActiveForms = async (creatorDiscordId) => {
    const client = getClient();
    const { data, error } = await client
        .from("forms")
        .select("*")
        .eq("creator_discord_id", creatorDiscordId)
        .gt("expires_at", new Date().toISOString())
        .order("created_at", { ascending: false });

    if (error) {
        throw new Error(`公開フォーム一覧の取得に失敗しました: ${error.message}`);
    }
    return (data ?? []).map(mapFormRow);
};

/**
 * フォームIDで有効期限内のフォームを取得する。期限切れ・存在しない場合は null。
 * @param {string} formId
 * @returns {Promise<{form: object, creatorProfile: object | null} | null>}
 */
export const fetchFormById = async (formId) => {
    const client = getClient();
    const { data, error } = await client
        .from("forms")
        .select("*")
        .eq("id", formId)
        .gt("expires_at", new Date().toISOString())
        .maybeSingle();

    if (error) {
        throw new Error(`フォームの読み込みに失敗しました: ${error.message}`);
    }
    if (!data) {
        return null;
    }
    const form = mapFormRow(data);
    const profiles = await fetchUserProfilesByIds([form.creatorDiscordId]);
    return {
        form,
        creatorProfile: profiles[form.creatorDiscordId] ?? null,
    };
};

/**
 * 複数のフォームIDのうち、現在も Supabase 上で有効期限内に存在するID集合を返す。
 * @param {string[]} formIds
 * @returns {Promise<Set<string>>}
 */
export const fetchExistingFormIds = async (formIds) => {
    if (!isSupabaseConfigured() || formIds.length === 0) {
        return new Set();
    }
    const client = getClient();
    const uniqueIds = Array.from(new Set(formIds));
    const { data, error } = await client
        .from("forms")
        .select("id")
        .in("id", uniqueIds)
        .gt("expires_at", new Date().toISOString());

    if (error) {
        throw new Error(`フォーム存在確認に失敗しました: ${error.message}`);
    }
    return new Set((data ?? []).map((row) => row.id));
};

/**
 * フォームに対する自分の既存回答を取得する。
 * @param {string} formId
 * @param {string} discordId
 * @returns {Promise<object | null>}
 */
export const fetchMyResponse = async (formId, discordId) => {
    const client = getClient();
    const { data, error } = await client
        .from("responses")
        .select("*")
        .eq("form_id", formId)
        .eq("respondent_discord_id", discordId)
        .maybeSingle();

    if (error) {
        throw new Error(`既存回答の確認に失敗しました: ${error.message}`);
    }
    if (!data) {
        return null;
    }
    return {
        id: data.id,
        formId: data.form_id,
        respondentDiscordId: data.respondent_discord_id,
        answers: data.answers ?? {},
        createdAt: data.created_at,
        updatedAt: data.updated_at,
    };
};

/**
 * 回答を送信または上書き更新する（1人1回答）。
 * @param {string} formId
 * @param {string} discordId
 * @param {Record<string, any>} answers
 * @param {boolean} isUpdate
 * @returns {Promise<object>}
 */
export const submitResponse = async (formId, discordId, answers, isUpdate) => {
    const client = getClient();
    const nowIso = new Date().toISOString();

    if (isUpdate) {
        const { data, error } = await client
            .from("responses")
            .update({
                answers,
                updated_at: nowIso,
            })
            .eq("form_id", formId)
            .eq("respondent_discord_id", discordId)
            .select("*")
            .single();

        if (error) {
            throw new Error(`回答の更新に失敗しました: ${error.message}`);
        }
        return data;
    }

    const { data, error } = await client
        .from("responses")
        .insert({
            form_id: formId,
            respondent_discord_id: discordId,
            answers,
            created_at: nowIso,
            updated_at: nowIso,
        })
        .select("*")
        .single();

    if (error) {
        if (error.code === "23505") {
            throw new Error("このフォームにはすでに回答済みです。");
        }
        throw new Error(`回答の送信に失敗しました: ${error.message}`);
    }
    return data;
};

/**
 * フォームの全回答と回答者プロフィールを取得する（RLSでアクセス権チェック済み）。
 * @param {string} formId
 * @returns {Promise<{responses: Array<object>, profiles: Record<string, any>}>}
 */
export const fetchFormResponses = async (formId) => {
    const client = getClient();
    const { data, error } = await client
        .from("responses")
        .select("*")
        .eq("form_id", formId)
        .order("updated_at", { ascending: false });

    if (error) {
        throw new Error(`集計結果の取得に失敗しました: ${error.message}`);
    }

    const responses = (data ?? []).map((row) => ({
        id: row.id,
        formId: row.form_id,
        respondentDiscordId: row.respondent_discord_id,
        answers: row.answers ?? {},
        createdAt: row.created_at,
        updatedAt: row.updated_at,
    }));

    const ids = responses.map((r) => r.respondentDiscordId);
    const profiles = await fetchUserProfilesByIds(ids);

    return { responses, profiles };
};

/**
 * 作成者が公開中フォームを手動で受付終了する。
 * 最新回答スナップショットを取得したうえで DB からフォームを削除する。
 * @param {string} formId
 * @returns {Promise<{capturedAt: string, responses: Array<object>, profiles: Record<string, any>}>}
 */
export const closeFormEarly = async (formId) => {
    const client = getClient();
    const { responses, profiles } = await fetchFormResponses(formId);

    const { error } = await client.from("forms").delete().eq("id", formId);
    if (error) {
        throw new Error(`フォームの受付終了に失敗しました: ${error.message}`);
    }

    return {
        capturedAt: new Date().toISOString(),
        responses,
        profiles,
    };
};

/**
 * 期限切れフォームを DB から掃除する（失敗してもアプリ動作は止めない）。
 */
export const purgeExpiredFormsBestEffort = async () => {
    if (!isSupabaseConfigured()) {
        return;
    }
    try {
        const client = getClient();
        await client.rpc("purge_expired_forms");
    } catch {
        // ベストエフォートのため無視
    }
};
