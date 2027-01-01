// The window that tells how to get the skill. It needs no other file, so it opens even where no island can grow.
{
  const skill = document.getElementById('skill'); document.getElementById('get').onclick = () => skill.showModal();
  skill.addEventListener('click', ({ target, clientX: x, clientY: y }) => { const { left, right, top, bottom } = skill.getBoundingClientRect(); if (target === skill && (x < left || x > right || y < top || y > bottom)) skill.close(); });
  for (const button of skill.querySelectorAll('.command button')) button.onclick = async () => {
    const code = button.previousElementSibling; try { await navigator.clipboard.writeText(code.textContent); button.textContent = 'Copied'; setTimeout(() => { button.textContent = 'Copy'; }, 2000); } catch { getSelection().selectAllChildren(code); }
  };
}
