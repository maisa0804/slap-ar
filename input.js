// キーワード入力フォームのロジック

const form = document.getElementById('input-form')
const input = document.getElementById('keyword-input')
const tags = document.querySelectorAll('.tag')

// タグをクリックするとinputに入力される
tags.forEach(tag => {
  tag.addEventListener('click', () => {
    input.value = tag.textContent
    input.focus()
  })
})

// フォーム送信でlocalStorageに保存してAR画面へ遷移
form.addEventListener('submit', (e) => {
  e.preventDefault()
  const keyword = input.value.trim()
  if (!keyword) return

  localStorage.setItem('slap-ar-keyword', keyword)
  window.location.href = '/index.html'
})
