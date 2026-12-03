<script setup lang="ts">
// Approved final text: docs/internal/legal/release-2026-12/final/CONTACT_FINAL.md (keep the two in step).
definePageMeta({ public: true })
</script>

<template>
  <LegalPage title="お問い合わせ" :draft="!LEGAL_DOCS_FINAL">
    <p>「みんなの出欠」へのご相談は、Googleフォームでお受けしています。チームの予定や出欠のルールなど、チームの運営に関することは、各チームのオーナー・管理者にお問い合わせください。</p>
    <p><a :href="CONTACT_FORM_URL" target="_blank" rel="noopener noreferrer">お問い合わせフォームを開く</a></p>
    <p>次のご相談は、どれもこのフォームからお送りください。</p>
    <ul>
    <li>使い方・不具合・ご意見、ログインやオーナー交代についてのご質問</li>
    <li>退会の手続きができない場合のご相談</li>
    <li>個人情報の開示・訂正・削除・利用停止などのご請求</li>
    </ul>
    <p>フォームでは、返信先のメールアドレスの入力が必要です。返信までに数日かかることがあります。</p>
    <LegalSection title="ご自身でできる手続き">
    <ul>
    <li>退会：ログイン後の「アカウント」→「アカウントを削除（退会）」。他のメンバーがいるチームのオーナーは、先にオーナー交代の依頼を送り、相手の承認を受ける必要があります。利用規約に同意していなくても、退会の手続きは行えます。</li>
    <li>特定のチームだけをやめる：そのチームの画面から脱退できます。</li>
    <li>お子さんの登録だけを取り消す：「回答する人」→「設定・家族招待」→「この登録を取り消す」。</li>
    <li>退会後も残る情報があります。詳しくは<NuxtLink to="/privacy">プライバシーポリシー</NuxtLink>をご確認ください。</li>
    </ul>
    </LegalSection>
    <LegalSection title="お問い合わせ時のお願い">
    <ul>
    <li>不具合の場合は、操作した画面、行った操作、発生した日時、端末・ブラウザ、表示されたエラーを、分かる範囲でお知らせください。</li>
    <li>パスワード、認証コード、チームの参加用URL、家族招待リンクは送らないでください。</li>
    <li>お子さんや他の利用者の氏名など、相談に必要のない個人情報は書かないでください。</li>
    <li>個人情報やアカウントに関するご請求では、ご本人や保護者であることを確認するため、運営者から、本サービスにご登録のGoogleメールアドレス宛てに確認のご連絡をします。本人確認書類などは、案内を受ける前に送らないでください。</li>
    </ul>
    <p>お問い合わせの内容と返信先のメールアドレスは、対応と必要な確認のために利用し、対応に必要な期間保持します。</p>
    </LegalSection>
    <LegalSection title="運営者">
    <ul>
    <li>運営名称：{{ OPERATOR_NAME }}（個人運営・活動名／屋号）</li>
    <li>住所・氏名：ご請求があれば、遅滞なくお知らせします。</li>
    </ul>
    <p><NuxtLink to="/terms">利用規約</NuxtLink>・<NuxtLink to="/privacy">プライバシーポリシー</NuxtLink></p>
    </LegalSection>
  </LegalPage>
</template>
