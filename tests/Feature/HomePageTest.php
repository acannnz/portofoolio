<?php

namespace Tests\Feature;

use Illuminate\Support\Facades\File;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

class HomePageTest extends TestCase
{
    /** A public folder of its own, so the tests do not depend on whether lab-3d has been built. */
    private function publicFolder(?string $page): void
    {
        $folder = storage_path('framework/testing/public-'.uniqid());
        File::ensureDirectoryExists("$folder/lab");
        File::copyDirectory(public_path('build'), "$folder/build");
        if ($page !== null) {
            File::put("$folder/lab/index.html", $page);
        }
        $this->app->usePublicPath($folder);
        $this->beforeApplicationDestroyed(fn () => File::deleteDirectory($folder));
    }

    public function test_home_is_the_3d_page(): void
    {
        $this->publicFolder('<h1>Halaman 3D</h1>');

        $this->get('/')
            ->assertOk()
            ->assertHeader('Content-Type', 'text/html; charset=utf-8')
            ->assertSee('<h1>Halaman 3D</h1>', false);
    }

    public function test_the_3d_page_may_be_indexed_and_links_every_case_study(): void
    {
        $html = file_get_contents(base_path('lab-3d/index.html'));

        $this->assertStringNotContainsString('noindex', $html);
        foreach (config('portfolio.projects') as $project) {
            if (isset($project['case_study'])) {
                $this->assertStringContainsString("/projects/{$project['slug']}", $html);
            }
        }
    }

    public function test_home_falls_back_to_the_earlier_page_without_the_3d_build(): void
    {
        $this->publicFolder(null);

        $this->get('/')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('Home')
                ->has('profile.name')
                ->has('profile.skills', 6)
                ->has('profile.projects')
                ->has('profile.experience')
            );
    }

    public function test_projects_never_use_placeholder_links(): void
    {
        foreach (config('portfolio.projects') as $project) {
            $this->assertNotSame('#', $project['demo'], "{$project['title']} has a '#' demo link");
            $this->assertNotSame('#', $project['github'], "{$project['title']} has a '#' github link");
        }
    }

    public function test_case_study_page_renders_with_its_project(): void
    {
        $this->get('/projects/sistem-klinik')
            ->assertOk()
            ->assertSee('Case Study', false)
            ->assertInertia(fn (Assert $page) => $page
                ->component('CaseStudy')
                ->where('project.slug', 'sistem-klinik')
                ->has('project.case_study.modules')
                ->has('project.case_study.highlights')
                ->has('number')
                ->has('profile.name')
            );
    }

    public function test_unknown_case_study_returns_404(): void
    {
        $this->get('/projects/does-not-exist')->assertNotFound();
    }

    public function test_every_case_study_has_the_sections_the_page_needs(): void
    {
        foreach (config('portfolio.projects') as $project) {
            if (! isset($project['case_study'])) {
                continue;
            }
            $this->assertNotEmpty($project['slug'] ?? null, "{$project['title']} has a case study but no slug");
            foreach (['role', 'period', 'client', 'summary', 'challenges', 'modules', 'highlights', 'stack'] as $key) {
                $this->assertArrayHasKey($key, $project['case_study'], "{$project['title']} case study is missing '{$key}'");
            }
        }
    }

    public function test_every_skill_has_the_fields_the_ui_needs(): void
    {
        foreach (config('portfolio.skills') as $skill) {
            foreach (['name', 'category', 'serial', 'status', 'tags', 'icon'] as $key) {
                $this->assertArrayHasKey($key, $skill);
            }
        }
    }
}
